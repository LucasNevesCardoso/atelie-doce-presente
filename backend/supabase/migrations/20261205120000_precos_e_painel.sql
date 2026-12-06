-- Ateliê Doce Presente: login do painel /master, produtos, preço vigente e histórico de importações.
-- Dinheiro em centavos (integer). Datas em timestamptz; validade do preço em date (dia da loja).
-- Segurança: RLS ligado em todas as tabelas e nenhuma política. Só o backend (chave secreta /
-- service_role, que ignora RLS) lê e grava. anon e authenticated não têm acesso a nada.

create table public.administradores (
  id                bigint generated always as identity primary key,
  usuario           text not null unique check (usuario <> '' and usuario = lower(btrim(usuario))),
  senha_hash        text not null,
  criado_em         timestamptz not null default now(),
  ultima_entrada_em timestamptz
);

create table public.sessoes (
  token_hash       text primary key check (token_hash ~ '^[0-9a-f]{64}$'), -- SHA-256; o token só fica no cookie
  administrador_id bigint not null references public.administradores (id) on delete cascade,
  criada_em        timestamptz not null,
  expira_em        timestamptz not null
);
create index sessoes_por_expiracao on public.sessoes (expira_em);
create index sessoes_por_administrador on public.sessoes (administrador_id);

create table public.produtos (
  sku           text primary key check (sku <> ''),
  nome          text not null,
  peso          text not null default '',
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.importacoes (
  id               bigint generated always as identity primary key,
  administrador_id bigint not null references public.administradores (id),
  arquivo_nome     text not null,
  arquivo_sha256   text not null,
  total_linhas     integer not null check (total_linhas > 0),
  novos            integer not null default 0,
  baixas           integer not null default 0,
  altas            integer not null default 0,
  iguais           integer not null default 0,
  ignoradas        integer not null default 0, -- linhas com preço em branco (mantiveram o preço)
  criada_em        timestamptz not null
);
create index importacoes_por_administrador on public.importacoes (administrador_id);

-- Um preço por produto: o que o site mostra agora.
create table public.precos_atuais (
  sku                     text primary key references public.produtos (sku) on delete cascade,
  preco_centavos          integer not null check (preco_centavos > 0),
  -- preço riscado: só existe depois de uma baixa e é sempre maior que o atual
  preco_anterior_centavos integer check (preco_anterior_centavos is null or preco_anterior_centavos > preco_centavos),
  valido_ate              date,
  importacao_id           bigint not null references public.importacoes (id),
  atualizado_em           timestamptz not null
);
create index precos_atuais_por_importacao on public.precos_atuais (importacao_id);

-- Linha do tempo: cada importação grava uma linha por produto, mesmo quando o preço não muda.
create table public.historico_precos (
  id                      bigint generated always as identity primary key,
  importacao_id           bigint not null references public.importacoes (id),
  sku                     text not null references public.produtos (sku) on delete cascade,
  preco_centavos          integer not null check (preco_centavos > 0),
  preco_anterior_centavos integer,
  variacao                text not null check (variacao in ('novo', 'baixa', 'alta', 'igual')),
  valido_ate              date,
  unique (importacao_id, sku)
);
create index historico_por_produto on public.historico_precos (sku, id);

alter table public.administradores  enable row level security;
alter table public.sessoes          enable row level security;
alter table public.produtos         enable row level security;
alter table public.importacoes      enable row level security;
alter table public.precos_atuais    enable row level security;
alter table public.historico_precos enable row level security;

revoke all on public.administradores, public.sessoes, public.produtos, public.importacoes,
  public.precos_atuais, public.historico_precos from anon, authenticated;

-- Lista do painel e do site (o backend filtra a validade no fuso da loja).
create view public.precos_painel with (security_invoker = true) as
  select p.sku, p.nome, p.peso, a.preco_centavos, a.preco_anterior_centavos, a.valido_ate, a.atualizado_em
  from public.precos_atuais a
  join public.produtos p on p.sku = a.sku;

revoke all on public.precos_painel from anon, authenticated;

-- Preço gravado (vencido ou não) dos códigos de uma planilha (lista no corpo, não na URL).
create function public.precos_atuais_de(p_skus text[])
returns table (sku text, preco_centavos integer, preco_anterior_centavos integer, valido_ate date)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.sku, a.preco_centavos, a.preco_anterior_centavos, a.valido_ate
  from public.precos_atuais a
  where a.sku = any (p_skus);
$$;

-- Grava uma importação inteira numa transação (tudo ou nada).
-- A regra de preço (baixa = preço riscado, alta = só troca) é calculada no backend; aqui só se grava.
-- Cada linha traz o preço que estava no banco na hora da prévia: se mudou, nada é gravado (HTTP 409).
create function public.gravar_importacao(p_importacao jsonb, p_linhas jsonb)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id    bigint;
  v_linha jsonb;
  v_atual integer;
  v_agora timestamptz := (p_importacao ->> 'criada_em')::timestamptz;
begin
  -- uma importação por vez
  perform pg_advisory_xact_lock(hashtext('atelie.importacao_precos'));

  insert into public.importacoes
    (administrador_id, arquivo_nome, arquivo_sha256, total_linhas, novos, baixas, altas, iguais, ignoradas, criada_em)
  values (
    (p_importacao ->> 'administrador_id')::bigint,
    p_importacao ->> 'arquivo_nome',
    p_importacao ->> 'arquivo_sha256',
    (p_importacao ->> 'total_linhas')::integer,
    (p_importacao ->> 'novos')::integer,
    (p_importacao ->> 'baixas')::integer,
    (p_importacao ->> 'altas')::integer,
    (p_importacao ->> 'iguais')::integer,
    coalesce((p_importacao ->> 'ignoradas')::integer, 0),
    v_agora
  )
  returning id into v_id;

  for v_linha in select value from jsonb_array_elements(p_linhas) loop
    select a.preco_centavos into v_atual
    from public.precos_atuais a
    where a.sku = v_linha ->> 'sku'
    for update;

    if v_atual is distinct from (v_linha ->> 'preco_esperado_centavos')::integer then
      raise exception 'precos_mudaram' using errcode = 'PT409';
    end if;

    insert into public.produtos (sku, nome, peso, criado_em, atualizado_em)
    values (v_linha ->> 'sku', v_linha ->> 'nome', coalesce(v_linha ->> 'peso', ''), v_agora, v_agora)
    on conflict (sku) do update
      set nome = excluded.nome, peso = excluded.peso, atualizado_em = excluded.atualizado_em;

    insert into public.precos_atuais (sku, preco_centavos, preco_anterior_centavos, valido_ate, importacao_id, atualizado_em)
    values (
      v_linha ->> 'sku',
      (v_linha ->> 'preco_centavos')::integer,
      (v_linha ->> 'preco_anterior_centavos')::integer,
      (v_linha ->> 'valido_ate')::date,
      v_id,
      v_agora
    )
    on conflict (sku) do update
      set preco_centavos = excluded.preco_centavos,
          preco_anterior_centavos = excluded.preco_anterior_centavos,
          valido_ate = excluded.valido_ate,
          importacao_id = excluded.importacao_id,
          atualizado_em = excluded.atualizado_em;

    insert into public.historico_precos (importacao_id, sku, preco_centavos, preco_anterior_centavos, variacao, valido_ate)
    values (
      v_id,
      v_linha ->> 'sku',
      (v_linha ->> 'preco_centavos')::integer,
      (v_linha ->> 'preco_anterior_centavos')::integer,
      v_linha ->> 'variacao',
      (v_linha ->> 'valido_ate')::date
    );
  end loop;

  return v_id;
end;
$$;

revoke execute on function public.precos_atuais_de(text[]) from public, anon, authenticated;
revoke execute on function public.gravar_importacao(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.precos_atuais_de(text[]) to service_role;
grant execute on function public.gravar_importacao(jsonb, jsonb) to service_role;

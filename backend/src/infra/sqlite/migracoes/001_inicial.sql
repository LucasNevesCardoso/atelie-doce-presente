-- Esquema inicial: login do painel, produtos, preço vigente e histórico de cada importação.
-- Datas em texto ISO 8601 (UTC); validade em AAAA-MM-DD (dia da loja). Dinheiro em centavos (inteiro).

CREATE TABLE administradores (
  id               INTEGER PRIMARY KEY,
  usuario          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash       TEXT NOT NULL,
  criado_em        TEXT NOT NULL,
  ultima_entrada_em TEXT
);

CREATE TABLE sessoes (
  token_hash       TEXT PRIMARY KEY,               -- SHA-256 do token; o token em si só fica no cookie
  administrador_id INTEGER NOT NULL REFERENCES administradores(id) ON DELETE CASCADE,
  criada_em        TEXT NOT NULL,
  expira_em        TEXT NOT NULL
);
CREATE INDEX sessoes_por_expiracao ON sessoes(expira_em);

CREATE TABLE produtos (
  sku              TEXT PRIMARY KEY,
  nome             TEXT NOT NULL,
  peso             TEXT NOT NULL DEFAULT '',
  criado_em        TEXT NOT NULL,
  atualizado_em    TEXT NOT NULL
);

CREATE TABLE importacoes (
  id               INTEGER PRIMARY KEY,
  administrador_id INTEGER NOT NULL REFERENCES administradores(id),
  arquivo_nome     TEXT NOT NULL,
  arquivo_sha256   TEXT NOT NULL,
  total_linhas     INTEGER NOT NULL CHECK (total_linhas > 0),
  novos            INTEGER NOT NULL DEFAULT 0,
  baixas           INTEGER NOT NULL DEFAULT 0,
  altas            INTEGER NOT NULL DEFAULT 0,
  iguais           INTEGER NOT NULL DEFAULT 0,
  ignoradas        INTEGER NOT NULL DEFAULT 0,
  criada_em        TEXT NOT NULL
);
CREATE INDEX importacoes_por_data ON importacoes(criada_em);

-- Um preço por produto: o que o site mostra agora.
CREATE TABLE precos_atuais (
  sku                     TEXT PRIMARY KEY REFERENCES produtos(sku) ON DELETE CASCADE,
  preco_centavos          INTEGER NOT NULL CHECK (preco_centavos > 0),
  -- preço riscado: só existe quando o último movimento foi uma baixa, e é sempre maior que o atual
  preco_anterior_centavos INTEGER CHECK (preco_anterior_centavos IS NULL OR preco_anterior_centavos > preco_centavos),
  valido_ate              TEXT CHECK (valido_ate IS NULL OR valido_ate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  importacao_id           INTEGER NOT NULL REFERENCES importacoes(id),
  atualizado_em           TEXT NOT NULL
);

-- Linha do tempo: cada importação grava uma linha por produto, mesmo quando o preço não muda.
CREATE TABLE historico_precos (
  id                      INTEGER PRIMARY KEY,
  importacao_id           INTEGER NOT NULL REFERENCES importacoes(id),
  sku                     TEXT NOT NULL REFERENCES produtos(sku) ON DELETE CASCADE,
  preco_centavos          INTEGER NOT NULL CHECK (preco_centavos > 0),
  preco_anterior_centavos INTEGER,
  variacao                TEXT NOT NULL CHECK (variacao IN ('novo', 'baixa', 'alta', 'igual')),
  valido_ate              TEXT,
  UNIQUE (importacao_id, sku)
);
CREATE INDEX historico_por_produto ON historico_precos(sku, id);

// Banco de produção: Supabase (Postgres) pela API REST, com a chave secreta do servidor.
// O esquema está em backend/supabase/migrations/.
import type {
  ImportacaoRegistrada, PrecoAprovado, PrecoGravado, PrecoNoPainel, RepositorioAdministradores, RepositorioPrecos, RepositorioSessoes, Repositorios,
} from '../../aplicacao/portas.ts';
import { criarClienteRest, valorFiltro, type ClienteRest, type OpcoesSupabase } from './cliente.ts';

type Linha = Record<string, unknown>;
const linhas = (dados: unknown) => (Array.isArray(dados) ? (dados as Linha[]) : []);
const texto = (v: unknown) => String(v ?? '');
const numeroOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const textoOuNulo = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function repositoriosSupabase(op: OpcoesSupabase): Repositorios {
  const rest = criarClienteRest(op);
  return {
    administradores: administradores(rest),
    sessoes: sessoes(rest),
    precos: precos(rest),
    fechar: async () => undefined,
  };
}

function administradores(rest: ClienteRest): RepositorioAdministradores {
  return {
    async buscarPorUsuario(usuario) {
      const [l] = linhas(await rest('GET', `administradores?select=id,usuario,senha_hash&usuario=eq.${valorFiltro(usuario)}`));
      return l ? { id: Number(l.id), usuario: texto(l.usuario), senhaHash: texto(l.senha_hash) } : null;
    },
    async criar(usuario, senhaHash, agora) {
      const [l] = linhas(await rest('POST', 'administradores?select=id,usuario', {
        corpo: { usuario, senha_hash: senhaHash, criado_em: agora.toISOString() },
        prefer: 'return=representation',
      }));
      return { id: Number(l?.id), usuario: texto(l?.usuario) };
    },
    async trocarSenha(id, senhaHash) {
      await rest('PATCH', `administradores?id=eq.${valorFiltro(id)}`, { corpo: { senha_hash: senhaHash } });
    },
    async registrarEntrada(id, agora) {
      await rest('PATCH', `administradores?id=eq.${valorFiltro(id)}`, { corpo: { ultima_entrada_em: agora.toISOString() } });
    },
  };
}

function sessoes(rest: ClienteRest): RepositorioSessoes {
  return {
    async criar(s) {
      await rest('POST', 'sessoes', {
        corpo: {
          token_hash: s.tokenHash,
          administrador_id: s.administradorId,
          criada_em: s.criadaEm.toISOString(),
          expira_em: s.expiraEm.toISOString(),
        },
      });
    },
    async buscarAdministrador(tokenHash, agora) {
      const [l] = linhas(await rest('GET',
        `sessoes?select=administradores(id,usuario)&token_hash=eq.${valorFiltro(tokenHash)}&expira_em=gt.${valorFiltro(agora.toISOString())}`));
      const admin = l?.administradores as Linha | undefined;
      return admin ? { id: Number(admin.id), usuario: texto(admin.usuario) } : null;
    },
    async remover(tokenHash) {
      await rest('DELETE', `sessoes?token_hash=eq.${valorFiltro(tokenHash)}`);
    },
    async removerDoAdministrador(id) {
      await rest('DELETE', `sessoes?administrador_id=eq.${valorFiltro(id)}`);
    },
    async removerExpiradas(agora) {
      const apagadas = await rest('DELETE', `sessoes?select=token_hash&expira_em=lte.${valorFiltro(agora.toISOString())}`, {
        prefer: 'return=representation',
      });
      return linhas(apagadas).length;
    },
  };
}

function precos(rest: ClienteRest): RepositorioPrecos {
  return {
    async buscarAtuais(skus) {
      const mapa = new Map<string, PrecoGravado>();
      if (skus.length === 0) return mapa;
      for (const l of linhas(await rest('POST', 'rpc/precos_atuais_de', { corpo: { p_skus: skus } }))) {
        mapa.set(texto(l.sku), {
          centavos: Number(l.preco_centavos),
          anteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
          validoAte: textoOuNulo(l.valido_ate),
        });
      }
      return mapa;
    },

    async listar(): Promise<PrecoNoPainel[]> {
      const dados = await rest('GET',
        'precos_painel?select=sku,nome,peso,preco_centavos,preco_anterior_centavos,valido_ate,atualizado_em&order=nome.asc');
      return linhas(dados).map((l) => ({
        sku: texto(l.sku),
        nome: texto(l.nome),
        peso: texto(l.peso),
        precoCentavos: Number(l.preco_centavos),
        precoAnteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
        validoAte: textoOuNulo(l.valido_ate),
        atualizadoEm: texto(l.atualizado_em),
      }));
    },

    async gravarImportacao(i, novos) {
      const id = await rest('POST', 'rpc/gravar_importacao', {
        corpo: {
          p_importacao: {
            administrador_id: i.administradorId,
            arquivo_nome: i.arquivoNome,
            arquivo_sha256: i.arquivoSha256,
            total_linhas: i.resumo.total,
            novos: i.resumo.novos,
            baixas: i.resumo.baixas,
            altas: i.resumo.altas,
            iguais: i.resumo.iguais,
            ignoradas: i.resumo.ignoradas,
            criada_em: i.criadaEm.toISOString(),
          },
          p_linhas: novos.map((n) => ({
            sku: n.sku,
            nome: n.nome,
            peso: n.peso,
            preco_centavos: n.preco.centavos,
            preco_anterior_centavos: n.preco.anteriorCentavos,
            variacao: n.preco.variacao,
            valido_ate: n.validoAte,
            preco_esperado_centavos: n.precoEsperadoCentavos,
          })),
        },
      });
      return Number(id);
    },

    async listarAprovados(): Promise<PrecoAprovado[]> {
      // embute produto e importação (com o usuário) pelas chaves estrangeiras; só a chave secreta lê estas tabelas
      const dados = await rest('GET',
        'precos_atuais?select=sku,preco_centavos,preco_anterior_centavos,valido_ate,atualizado_em,' +
        'produtos(nome,peso),importacoes(id,criada_em,administradores(usuario))&order=sku.asc');
      return linhas(dados).map((l) => {
        const produto = (l.produtos as Linha | null) ?? {};
        const importacao = (l.importacoes as Linha | null) ?? {};
        return {
          sku: texto(l.sku),
          nome: texto(produto.nome),
          peso: texto(produto.peso),
          precoCentavos: Number(l.preco_centavos),
          precoAnteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
          validoAte: textoOuNulo(l.valido_ate),
          atualizadoEm: texto(l.atualizado_em),
          importacaoId: Number(importacao.id),
          aprovadoPor: texto((importacao.administradores as Linha | null)?.usuario),
          aprovadoEm: texto(importacao.criada_em),
        };
      });
    },

    async listarImportacoes(limite): Promise<ImportacaoRegistrada[]> {
      const dados = await rest('GET',
        'importacoes?select=id,arquivo_nome,total_linhas,novos,baixas,altas,iguais,ignoradas,criada_em,administradores(usuario)' +
        `&order=id.desc&limit=${valorFiltro(limite)}`);
      return linhas(dados).map((l) => ({
        id: Number(l.id),
        usuario: texto((l.administradores as Linha | null)?.usuario),
        arquivoNome: texto(l.arquivo_nome),
        criadaEm: texto(l.criada_em),
        resumo: {
          total: Number(l.total_linhas), novos: Number(l.novos), baixas: Number(l.baixas),
          altas: Number(l.altas), iguais: Number(l.iguais), ignoradas: Number(l.ignoradas), comErro: 0,
        },
      }));
    },
  };
}

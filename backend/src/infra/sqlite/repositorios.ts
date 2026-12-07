// Banco SQLite: usado nos testes (em memória) e no modo offline. Produção usa o Supabase.
// SQL sempre com parâmetros (nada de concatenar texto do usuário).
import type { DatabaseSync } from 'node:sqlite';
import { ErroConcorrencia } from '../../dominio/erros.ts';
import type {
  ImportacaoRegistrada, NovaImportacao, NovoPrecoProduto, PrecoAprovado, PrecoGravado, PrecoNoPainel, RepositorioAdministradores,
  RepositorioPrecos, RepositorioSessoes, Repositorios,
} from '../../aplicacao/portas.ts';
import { abrirSqlite, emTransacao } from './conexao.ts';

type Linha = Record<string, unknown>;
const texto = (v: unknown) => String(v ?? '');
const numeroOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const textoOuNulo = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function repositoriosSqlite(caminho: string): Repositorios {
  const db = abrirSqlite(caminho);
  return {
    administradores: administradores(db),
    sessoes: sessoes(db),
    precos: precos(db),
    fechar: async () => db.close(),
  };
}

function administradores(db: DatabaseSync): RepositorioAdministradores {
  const porUsuario = db.prepare('SELECT id, usuario, senha_hash FROM administradores WHERE usuario = ?');
  const inserir = db.prepare('INSERT INTO administradores (usuario, senha_hash, criado_em) VALUES (?, ?, ?)');
  const trocar = db.prepare('UPDATE administradores SET senha_hash = ? WHERE id = ?');
  const entrada = db.prepare('UPDATE administradores SET ultima_entrada_em = ? WHERE id = ?');

  return {
    async buscarPorUsuario(usuario) {
      const l = porUsuario.get(usuario) as Linha | undefined;
      return l ? { id: Number(l.id), usuario: texto(l.usuario), senhaHash: texto(l.senha_hash) } : null;
    },
    async criar(usuario, senhaHash, agora) {
      const r = inserir.run(usuario, senhaHash, agora.toISOString());
      return { id: Number(r.lastInsertRowid), usuario };
    },
    async trocarSenha(id, senhaHash) {
      trocar.run(senhaHash, id);
    },
    async registrarEntrada(id, agora) {
      entrada.run(agora.toISOString(), id);
    },
  };
}

function sessoes(db: DatabaseSync): RepositorioSessoes {
  const inserir = db.prepare('INSERT INTO sessoes (token_hash, administrador_id, criada_em, expira_em) VALUES (?, ?, ?, ?)');
  const buscar = db.prepare(`
    SELECT a.id, a.usuario FROM sessoes s JOIN administradores a ON a.id = s.administrador_id
    WHERE s.token_hash = ? AND s.expira_em > ?`);
  const apagar = db.prepare('DELETE FROM sessoes WHERE token_hash = ?');
  const apagarDoAdmin = db.prepare('DELETE FROM sessoes WHERE administrador_id = ?');
  const apagarVencidas = db.prepare('DELETE FROM sessoes WHERE expira_em <= ?');

  return {
    async criar(s) {
      inserir.run(s.tokenHash, s.administradorId, s.criadaEm.toISOString(), s.expiraEm.toISOString());
    },
    async buscarAdministrador(tokenHash, agora) {
      const l = buscar.get(tokenHash, agora.toISOString()) as Linha | undefined;
      return l ? { id: Number(l.id), usuario: texto(l.usuario) } : null;
    },
    async remover(tokenHash) {
      apagar.run(tokenHash);
    },
    async removerDoAdministrador(id) {
      apagarDoAdmin.run(id);
    },
    async removerExpiradas(agora) {
      return Number(apagarVencidas.run(agora.toISOString()).changes);
    },
  };
}

function precos(db: DatabaseSync): RepositorioPrecos {
  const atuaisDe = db.prepare(`
    SELECT sku, preco_centavos, preco_anterior_centavos, valido_ate FROM precos_atuais
    WHERE sku IN (SELECT value FROM json_each(?))`);
  const precoAtual = db.prepare('SELECT preco_centavos FROM precos_atuais WHERE sku = ?');
  const inserirImportacao = db.prepare(`
    INSERT INTO importacoes (administrador_id, arquivo_nome, arquivo_sha256, total_linhas, novos, baixas, altas, iguais, ignoradas, criada_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const salvarProduto = db.prepare(`
    INSERT INTO produtos (sku, nome, peso, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (sku) DO UPDATE SET nome = excluded.nome, peso = excluded.peso, atualizado_em = excluded.atualizado_em`);
  const salvarAtual = db.prepare(`
    INSERT INTO precos_atuais (sku, preco_centavos, preco_anterior_centavos, valido_ate, importacao_id, atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (sku) DO UPDATE SET
      preco_centavos = excluded.preco_centavos, preco_anterior_centavos = excluded.preco_anterior_centavos,
      valido_ate = excluded.valido_ate, importacao_id = excluded.importacao_id, atualizado_em = excluded.atualizado_em`);
  const registrarHistorico = db.prepare(`
    INSERT INTO historico_precos (importacao_id, sku, preco_centavos, preco_anterior_centavos, variacao, valido_ate)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const listarTodos = db.prepare(`
    SELECT p.sku, p.nome, p.peso, a.preco_centavos, a.preco_anterior_centavos, a.valido_ate, a.atualizado_em
    FROM precos_atuais a JOIN produtos p ON p.sku = a.sku ORDER BY p.nome COLLATE NOCASE`);
  const aprovados = db.prepare(`
    SELECT p.sku, p.nome, p.peso, a.preco_centavos, a.preco_anterior_centavos, a.valido_ate, a.atualizado_em,
           i.id AS importacao_id, i.criada_em, ad.usuario
    FROM precos_atuais a
    JOIN produtos p ON p.sku = a.sku
    JOIN importacoes i ON i.id = a.importacao_id
    JOIN administradores ad ON ad.id = i.administrador_id
    ORDER BY p.sku`);
  const importacoesRecentes = db.prepare(`
    SELECT i.id, a.usuario, i.arquivo_nome, i.total_linhas, i.novos, i.baixas, i.altas, i.iguais, i.ignoradas, i.criada_em
    FROM importacoes i JOIN administradores a ON a.id = i.administrador_id ORDER BY i.id DESC LIMIT ?`);

  const conferirEsperado = (linha: NovoPrecoProduto) => {
    const atual = numeroOuNulo((precoAtual.get(linha.sku) as Linha | undefined)?.preco_centavos);
    if (atual !== linha.precoEsperadoCentavos) throw new ErroConcorrencia();
  };

  return {
    async buscarAtuais(skus) {
      const mapa = new Map<string, PrecoGravado>();
      for (const l of atuaisDe.all(JSON.stringify(skus)) as Linha[]) {
        mapa.set(texto(l.sku), {
          centavos: Number(l.preco_centavos),
          anteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
          validoAte: textoOuNulo(l.valido_ate),
        });
      }
      return mapa;
    },

    async listar(): Promise<PrecoNoPainel[]> {
      return (listarTodos.all() as Linha[]).map((l) => ({
        sku: texto(l.sku),
        nome: texto(l.nome),
        peso: texto(l.peso),
        precoCentavos: Number(l.preco_centavos),
        precoAnteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
        validoAte: textoOuNulo(l.valido_ate),
        atualizadoEm: texto(l.atualizado_em),
      }));
    },

    async gravarImportacao(i: NovaImportacao, linhas) {
      const quando = i.criadaEm.toISOString();
      const r = i.resumo;
      return emTransacao(db, () => {
        const id = Number(inserirImportacao.run(
          i.administradorId, i.arquivoNome, i.arquivoSha256, r.total, r.novos, r.baixas, r.altas, r.iguais, r.ignoradas, quando,
        ).lastInsertRowid);
        for (const linha of linhas) {
          conferirEsperado(linha);
          const { centavos, anteriorCentavos, variacao } = linha.preco;
          salvarProduto.run(linha.sku, linha.nome, linha.peso, quando, quando);
          salvarAtual.run(linha.sku, centavos, anteriorCentavos, linha.validoAte, id, quando);
          registrarHistorico.run(id, linha.sku, centavos, anteriorCentavos, variacao, linha.validoAte);
        }
        return id;
      });
    },

    async listarAprovados(): Promise<PrecoAprovado[]> {
      return (aprovados.all() as Linha[]).map((l) => ({
        sku: texto(l.sku),
        nome: texto(l.nome),
        peso: texto(l.peso),
        precoCentavos: Number(l.preco_centavos),
        precoAnteriorCentavos: numeroOuNulo(l.preco_anterior_centavos),
        validoAte: textoOuNulo(l.valido_ate),
        atualizadoEm: texto(l.atualizado_em),
        importacaoId: Number(l.importacao_id),
        aprovadoPor: texto(l.usuario),
        aprovadoEm: texto(l.criada_em),
      }));
    },

    async listarImportacoes(limite): Promise<ImportacaoRegistrada[]> {
      return (importacoesRecentes.all(limite) as Linha[]).map((l) => ({
        id: Number(l.id),
        usuario: texto(l.usuario),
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

import { createHash } from 'node:crypto';
import { ErroConcorrencia, ErroValidacao } from '../dominio/erros.ts';
import { descontoPercentual } from '../dominio/regra-preco.ts';
import { estaVigente, hojeNoFuso } from '../dominio/validade.ts';
import { analisarImportacao, type AnaliseImportacao } from './analisar-importacao.ts';
import { linhasDoEspelho } from './espelho-precos.ts';
import { gerarModeloPlanilha } from './modelo-planilha.ts';
import { lerPlanilhaDePrecos } from './planilha-precos.ts';
import type { Administrador, Catalogo, EspelhoPrecos, ImportacaoRegistrada, PrecoNoPainel, Relogio, RepositorioPrecos } from './portas.ts';

/** Planilha com erro: leva a análise completa para o painel mostrar o que corrigir. */
export class ErroImportacaoRecusada extends Error {
  override name = 'ErroImportacaoRecusada';
  readonly analise: AnaliseImportacao;
  constructor(analise: AnaliseImportacao) {
    super(`A planilha tem ${analise.resumo.comErro} linha(s) com erro. Nada foi importado.`);
    this.analise = analise;
  }
}

/** O que o site público recebe: só o necessário para mostrar o preço. */
export interface PrecoVisivel {
  readonly sku: string;
  readonly precoCentavos: number;
  readonly precoAnteriorCentavos: number | null;
  readonly descontoPct: number;
}

export interface PrecoParaPainel extends PrecoVisivel {
  readonly nome: string;
  readonly peso: string;
  readonly validoAte: string | null;
  readonly vigente: boolean;
  readonly atualizadoEm: string;
}

/** Prévia com a assinatura do que seria gravado: a confirmação só vale para exatamente esta prévia. */
export interface PreviaImportacao extends AnaliseImportacao {
  readonly assinatura: string;
}

export interface PedidoImportacao {
  /** Bytes do arquivo enviado (.xlsx ou .csv). */
  readonly arquivo: Uint8Array;
  readonly arquivoNome: string;
  /** Assinatura que a prévia devolveu. Se os preços mudaram desde então, nada é gravado. */
  readonly assinaturaPrevia: string;
  readonly administrador: Administrador;
}

export interface ResultadoImportacao {
  readonly importacaoId: number;
  readonly analise: AnaliseImportacao;
  /** A importação valeu, mas a cópia em CSV para o site não foi atualizada. */
  readonly avisoEspelho?: string;
}

/** Mensagem para o painel: sem caminho de arquivo nem detalhe do erro (esses vão só para o log). */
export const AVISO_ESPELHO_FALHOU =
  'Os preços foram importados, mas a cópia para o site (precos-aprovados.csv) não foi atualizada. Avise o suporte técnico e não publique o site antes disso.';

export interface ServicoPrecos {
  previa(arquivo: Uint8Array): Promise<PreviaImportacao>;
  importar(pedido: PedidoImportacao): Promise<ResultadoImportacao>;
  listarPublicos(): Promise<PrecoVisivel[]>;
  listarNoPainel(): Promise<PrecoParaPainel[]>;
  importacoesRecentes(): Promise<ImportacaoRegistrada[]>;
  /** Planilha padrão (.xlsx) com o catálogo e os preços em vigor. */
  modeloPlanilha(): Promise<Buffer>;
}

export interface DependenciasPrecos {
  readonly precos: RepositorioPrecos;
  readonly catalogo: Catalogo;
  readonly relogio: Relogio;
  readonly fusoLoja: string;
  /** null = sem PRECOS_CSV: nada é gravado fora do banco. */
  readonly espelho?: EspelhoPrecos | null;
  readonly registrarErro?: (erro: unknown) => void;
}

const IMPORTACOES_NO_HISTORICO = 30;
/** Histórico consultado para saber quem aprovou cada preço do espelho. */
const IMPORTACOES_PARA_O_ESPELHO = 1000;

export function criarServicoPrecos(dep: DependenciasPrecos): ServicoPrecos {
  const hoje = () => hojeNoFuso(dep.fusoLoja, dep.relogio.agora());
  const registrarErro = dep.registrarErro ?? ((erro: unknown) => console.error(erro));
  // Uma gravação do espelho por vez: o arquivo sempre termina com a foto do banco mais recente.
  let filaDoEspelho: Promise<unknown> = Promise.resolve();

  async function atualizarEspelho(espelho: EspelhoPrecos): Promise<string | undefined> {
    const vez = filaDoEspelho.then(async () => {
      const [precos, importacoes] = await Promise.all([dep.precos.listar(), dep.precos.listarImportacoes(IMPORTACOES_PARA_O_ESPELHO)]);
      await espelho.gravar(linhasDoEspelho(precos, importacoes, { fuso: dep.fusoLoja, hoje: hoje() }));
    });
    filaDoEspelho = vez.catch(() => {});
    try {
      await vez;
      return undefined;
    } catch (erro) {
      registrarErro(new Error('espelho dos preços (PRECOS_CSV) não foi gravado', { cause: erro }));
      return AVISO_ESPELHO_FALHOU;
    }
  }

  async function analisar(arquivo: Uint8Array): Promise<PreviaImportacao> {
    const planilha = lerPlanilhaDePrecos(arquivo);
    const atuais = await dep.precos.buscarAtuais([...new Set(planilha.map((l) => l.codigo).filter(Boolean))]);
    const analise = analisarImportacao(planilha, { catalogo: dep.catalogo, hoje: hoje(), atuais });
    return { ...analise, assinatura: assinar(arquivo, analise) };
  }

  return {
    previa: analisar,

    async importar({ arquivo, arquivoNome, assinaturaPrevia, administrador }) {
      const analise = await analisar(arquivo);
      if (!analise.valida) throw new ErroImportacaoRecusada(analise);
      if (analise.aGravar.length === 0) throw new ErroValidacao('nenhum preço preenchido: nada para importar');
      // o que seria gravado agora difere do que o administrador viu na prévia
      if (analise.assinatura !== assinaturaPrevia) throw new ErroConcorrencia();
      const importacaoId = await dep.precos.gravarImportacao(
        {
          administradorId: administrador.id,
          arquivoNome: nomeDeArquivoSeguro(arquivoNome),
          arquivoSha256: createHash('sha256').update(arquivo).digest('hex'),
          resumo: analise.resumo,
          criadaEm: dep.relogio.agora(),
        },
        analise.aGravar,
      );
      const avisoEspelho = dep.espelho ? await atualizarEspelho(dep.espelho) : undefined;
      return avisoEspelho ? { importacaoId, analise, avisoEspelho } : { importacaoId, analise };
    },

    async listarPublicos() {
      const dia = hoje();
      return (await dep.precos.listar()).filter((p) => estaVigente(p.validoAte, dia)).map(paraVisivel);
    },

    async listarNoPainel() {
      const dia = hoje();
      return (await dep.precos.listar()).map((p) => ({
        ...paraVisivel(p),
        nome: p.nome,
        peso: p.peso,
        validoAte: p.validoAte,
        vigente: estaVigente(p.validoAte, dia),
        atualizadoEm: p.atualizadoEm,
      }));
    },

    importacoesRecentes: () => dep.precos.listarImportacoes(IMPORTACOES_NO_HISTORICO),

    async modeloPlanilha() {
      const atuais = new Map((await dep.precos.listar()).map((p) => [p.sku, p]));
      const produtos = dep.catalogo.ativo ? dep.catalogo.todos() : [...atuais.values()];
      return gerarModeloPlanilha(produtos.map((p) => ({
        codigo: p.sku,
        nome: p.nome,
        peso: p.peso,
        precoCentavos: atuais.get(p.sku)?.precoCentavos ?? null,
        validoAte: atuais.get(p.sku)?.validoAte ?? null,
      })), hoje());
    },
  };
}

function paraVisivel(p: PrecoNoPainel): PrecoVisivel {
  return {
    sku: p.sku,
    precoCentavos: p.precoCentavos,
    precoAnteriorCentavos: p.precoAnteriorCentavos,
    descontoPct: descontoPercentual(p.precoAnteriorCentavos, p.precoCentavos),
  };
}

/** Resumo do arquivo e do que seria gravado (preço, riscado e o preço que estava no banco). */
function assinar(arquivo: Uint8Array, analise: AnaliseImportacao): string {
  return createHash('sha256').update(arquivo).update(JSON.stringify(analise.aGravar)).digest('hex');
}

function nomeDeArquivoSeguro(nome: string): string {
  const limpo = nome.replace(/[^\p{L}\p{N}._ -]/gu, '').trim().slice(0, 120);
  return limpo || 'planilha.csv';
}

// Formato das respostas da API do painel (/master/api/*).

export type Variacao = 'novo' | 'baixa' | 'alta' | 'igual';

export interface Resumo {
  readonly total: number;
  readonly novos: number;
  readonly baixas: number;
  readonly altas: number;
  readonly iguais: number;
  readonly ignoradas: number;
  readonly comErro: number;
}

export interface LinhaAnalisada {
  readonly numero: number;
  readonly sku: string;
  readonly nome: string;
  readonly precoAtualCentavos: number | null;
  readonly precoNovoCentavos: number | null;
  readonly precoRiscadoCentavos: number | null;
  readonly descontoPct: number;
  readonly variacao: Variacao | null;
  readonly validoAte: string | null;
  readonly ignorada: boolean;
  readonly erros: readonly string[];
}

export interface Analise {
  readonly valida: boolean;
  readonly resumo: Resumo;
  readonly linhas: readonly LinhaAnalisada[];
}

export interface PrecoNoPainel {
  readonly sku: string;
  readonly nome: string;
  readonly peso: string;
  readonly precoCentavos: number;
  readonly precoAnteriorCentavos: number | null;
  readonly descontoPct: number;
  readonly validoAte: string | null;
  readonly vigente: boolean;
  readonly atualizadoEm: string;
}

export interface Importacao {
  readonly id: number;
  readonly usuario: string;
  readonly arquivoNome: string;
  readonly resumo: Resumo;
  readonly criadaEm: string;
}

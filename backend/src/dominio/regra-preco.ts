/** O que aconteceu com o preço de um produto numa importação. */
export type Variacao = 'novo' | 'baixa' | 'alta' | 'igual';

export interface PrecoVigente {
  readonly centavos: number;
  /** Preço riscado no site. Só existe quando o último movimento foi uma baixa. */
  readonly anteriorCentavos: number | null;
}

export interface PrecoAtualizado extends PrecoVigente {
  readonly variacao: Variacao;
}

/**
 * Regra de preço do ateliê, aplicada a cada importação:
 * - primeiro preço do produto: só mostra o valor;
 * - baixou: o preço de antes fica riscado e o novo em destaque (desconto);
 * - subiu: só troca o valor, sem preço riscado;
 * - igual: nada muda (um desconto já anunciado continua no ar).
 */
export function atualizarPreco(vigente: PrecoVigente | null, novoCentavos: number): PrecoAtualizado {
  if (vigente === null) return { centavos: novoCentavos, anteriorCentavos: null, variacao: 'novo' };
  if (novoCentavos < vigente.centavos) {
    return { centavos: novoCentavos, anteriorCentavos: vigente.centavos, variacao: 'baixa' };
  }
  if (novoCentavos > vigente.centavos) return { centavos: novoCentavos, anteriorCentavos: null, variacao: 'alta' };
  return { centavos: vigente.centavos, anteriorCentavos: vigente.anteriorCentavos, variacao: 'igual' };
}

/** Desconto em % arredondado para baixo, para nunca anunciar mais do que o real. 0 = sem selo. */
export function descontoPercentual(anteriorCentavos: number | null, atualCentavos: number): number {
  if (anteriorCentavos === null || anteriorCentavos <= atualCentavos) return 0;
  return Math.floor(((anteriorCentavos - atualCentavos) / anteriorCentavos) * 100);
}

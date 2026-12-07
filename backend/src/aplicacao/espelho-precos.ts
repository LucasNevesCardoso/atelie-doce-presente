// Linhas de precos-aprovados.csv a partir do banco: os mesmos preços que /api/precos mostra.
import { estaVigente, hojeNoFuso, type DataIso } from '../dominio/validade.ts';
import type { ImportacaoRegistrada, LinhaEspelhoPreco, PrecoNoPainel } from './portas.ts';

/** Quando a importação que gravou o preço já saiu do histórico consultado. */
const APROVADOR_DESCONHECIDO = 'painel administrativo';

/**
 * Só preços vigentes hoje. aprovado_por = quem importou aquele preço + a data da importação no fuso da loja.
 * O preço guarda o instante da importação que o gravou (atualizadoEm = criadaEm da importação).
 */
export function linhasDoEspelho(
  precos: readonly PrecoNoPainel[],
  importacoes: readonly ImportacaoRegistrada[],
  { fuso, hoje }: { readonly fuso: string; readonly hoje: DataIso },
): LinhaEspelhoPreco[] {
  const quemImportou = new Map<number, string>();
  for (const i of importacoes) {
    const instante = Date.parse(i.criadaEm);
    if (!quemImportou.has(instante)) quemImportou.set(instante, i.usuario);
  }
  return precos
    .filter((p) => estaVigente(p.validoAte, hoje))
    .map((p) => {
      const instante = Date.parse(p.atualizadoEm);
      const usuario = quemImportou.get(instante) ?? APROVADOR_DESCONHECIDO;
      return {
        sku: p.sku,
        produto: p.nome,
        peso: p.peso,
        precoCentavos: p.precoCentavos,
        validoAte: p.validoAte,
        aprovadoPor: `${usuario} ${hojeNoFuso(fuso, new Date(instante))}`,
      };
    });
}

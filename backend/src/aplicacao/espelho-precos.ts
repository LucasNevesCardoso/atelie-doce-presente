// Linhas de precos-aprovados.csv a partir do banco: os mesmos preços que /api/precos mostra.
import { estaVigente, hojeNoFuso, type DataIso } from '../dominio/validade.ts';
import type { LinhaEspelhoPreco, PrecoAprovado } from './portas.ts';

/** Se o banco não trouxer o usuário (não deveria acontecer: a importação exige administrador). */
const APROVADOR_DESCONHECIDO = 'painel administrativo';

/**
 * Só preços vigentes hoje. aprovado_por = quem fez a importação que gravou o preço + a data dela no fuso da loja.
 * A importação vem do banco pela chave (importacao_id), não por comparação de horário.
 */
export function linhasDoEspelho(
  precos: readonly PrecoAprovado[],
  { fuso, hoje }: { readonly fuso: string; readonly hoje: DataIso },
): LinhaEspelhoPreco[] {
  return precos
    .filter((p) => estaVigente(p.validoAte, hoje))
    .map((p) => ({
      sku: p.sku,
      produto: p.nome,
      peso: p.peso,
      precoCentavos: p.precoCentavos,
      validoAte: p.validoAte,
      aprovadoPor: `${p.aprovadoPor.trim() || APROVADOR_DESCONHECIDO} ${hojeNoFuso(fuso, new Date(p.aprovadoEm))}`,
    }));
}

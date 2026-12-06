import { ErroValidacao } from './erros.ts';

/** Data no formato AAAA-MM-DD (compara como texto). */
export type DataIso = string;

/** "" → sem validade; "2026-12-31" ou "31/12/2026" → "2026-12-31". */
export function lerValidade(texto: string): DataIso | null {
  const valor = texto.trim();
  if (!valor) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(valor);
  const [ano, mes, dia] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3], br[2], br[1]] : [];
  if (!ano || !mes || !dia) throw new ErroValidacao(`validade inválida: "${valor}" (use 31/12/2026)`);

  const data = `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  if (!dataExiste(data)) throw new ErroValidacao(`validade inválida: "${valor}"`);
  return data;
}

function dataExiste(data: DataIso): boolean {
  const d = new Date(`${data}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data;
}

/** Dia de hoje no fuso da loja (a virada do dia é a de São Paulo, não a do servidor). */
export function hojeNoFuso(fuso: string, agora: Date): DataIso {
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}

/** Sem validade = vale até a próxima importação. Com validade = vale até o fim daquele dia. */
export function estaVigente(validade: DataIso | null, hoje: DataIso): boolean {
  return validade === null || validade >= hoje;
}

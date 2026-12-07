// Arco dos destaques: posição, tamanho e giro de cada caixa num quadro (função pura, testada em tests/arco.test.ts).

export interface Est { x: number; y: number; h: number; rz: number; ry: number; rx?: number; z: number; op: number; sx?: number; sy?: number }
export interface Colocada { j: number; prod: number; e: Est }
/**
 * Janela (`vw`, `vh`) e altura da seção (`H`), em px. `faixa`: no celular, o espaço livre para a caixa ativa,
 * do fundo do contador/Auto (`teto`) ao topo do texto do produto (`piso`), em px a partir do topo da seção.
 */
export interface Tela { vw: number; vh: number; H: number; faixa?: { teto: number; piso: number } }
/** Medidas de um quadro: a tela, o topo da seção e o relógio. `parado`: sem balanço (movimento reduzido). */
export interface Quadro extends Tela { top: number; now: number; parado: boolean }

// |k|: dx (não usado: x vem das larguras reais), dy, altura no desktop, rz, ry (unidades u, graus).
const SLOTS = [[0, 0, 430, 0, 0], [245, 24, 330, 4, 16], [452, 44, 312, 8, 26], [660, 80, 296, 12, 34], [860, 118, 280, 15, 40]];
// celular: o ativo do mesmo tamanho, vizinhos bem menores (atrás, sem cobrir o ativo)
const ALTURA_FONE = [430, 290, 250, 230, 210];
const HS = 0.86;
// celular baixo (iPhone SE, 568 px): caixa um pouco menor e mais abaixo, para não encostar no contador
const BAIXO = 640;
/** Quanto a caixa sobe ao flutuar, em unidades. */
const BALANCO = 9;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mod = (a: number, n: number) => ((a % n) + n) % n;

export const ehFone = (vw: number) => vw < 820;
const unidadeBase = (q: Tela) =>
  ehFone(q.vw) ? Math.min(q.vw / 560, q.H / (q.H < BAIXO ? 1060 : 1000)) : Math.min(q.vw / 1440, q.vh / 900);
const centroBase = (q: Tela) => (q.H < BAIXO ? 0.41 : q.H < 700 ? 0.37 : 0.4) * q.H;
/**
 * Celular: se a caixa ativa não cabe na faixa livre, ela diminui (só o necessário) e desce ou sobe para dentro dela.
 * Devolve a escala (≤ 1) e o centro em px. Com espaço sobrando, nada muda.
 */
function encaixe(q: Tela) {
  const cy = centroBase(q);
  if (!q.faixa) return { k: 1, cy };
  const { teto, piso } = q.faixa;
  const u = unidadeBase(q), h = alturaFone(0, u), balanco = BALANCO * u; // a caixa sobe até `balanco` ao flutuar
  const k = Math.min(1, Math.max(0, piso - teto - balanco) / h), meia = (h * k) / 2;
  return { k, cy: Math.min(Math.max(cy, teto + balanco + meia), piso - meia) };
}
/** Unidade do arco em px: o desenho foi feito para 560 u de largura no celular e 1440 u no desktop. */
export const unidade = (q: Tela) => unidadeBase(q) * (ehFone(q.vw) ? encaixe(q).k : 1);
/** Centro do arco (o produto ativo), em px, relativo ao topo da seção. */
export const centroY = (q: Tela) => (ehFone(q.vw) ? encaixe(q).cy : q.H / 2 - 78 * unidade(q));
/** Espaço livre entre duas caixas, em px. */
const folga = (q: Tela) => (ehFone(q.vw) ? Math.max(12, 0.04 * q.vw) : 28 * unidade(q));
const alturaFone = (slot: number, u: number) => ALTURA_FONE[Math.min(slot, 4)] * u * HS;
/** Altura da caixa no lugar `slot` (0 = ativo), em px. */
const altura = (slot: number, u: number, fone: boolean) => (fone ? alturaFone(slot, u) : SLOTS[Math.min(slot, 4)][2] * u * HS);

/**
 * Distância do centro até a caixa j com o produto P parado no centro. As caixas ficam em fila, cada uma a
 * `folga` da anterior, pela largura real de cada produto naquele lugar: nunca se sobrepõem, em qualquer tela.
 */
function distancia(j: number, P: number, largura: readonly number[], u: number, folga: number, fone: boolean) {
  const N = largura.length, n = j - P, s = Math.sign(n);
  const meia = (jj: number, slot: number) => (largura[mod(jj, N)] * altura(slot, u, fone)) / 2;
  let x = 0;
  for (let m = 1; m <= Math.abs(n); m++) x += meia(P + s * (m - 1), m - 1) + folga + meia(P + s * m, m);
  return s * x;
}

/** Quanto o dedo anda para trocar um produto, em px: a distância até o vizinho da direita do produto P. */
export const passoPx = (q: Tela, largura: readonly number[], P: number) =>
  distancia(P + 1, P, largura, unidade(q), folga(q), ehFone(q.vw));

/**
 * `pos`: posição contínua do arco (0 = produto 0 no centro). `largura[i]`: largura/altura da caixa do produto i.
 * Devolve as caixas de pos−5 a pos+5, da mais distante para a mais próxima (a do centro é desenhada por último).
 */
export function layoutArco(pos: number, largura: readonly number[], q: Quadro): Colocada[] {
  const N = largura.length;
  const u = unidade(q), fone = ehFone(q.vw);
  const cx = q.vw / 2, cy = q.top + centroY(q);
  const base = Math.floor(pos), t = pos - base, out: Colocada[] = [];
  const g = folga(q);
  for (let j = base - 5; j <= base + 5; j++) {
    const k = j - pos, a = Math.min(Math.abs(k), 4), i = Math.floor(a), f = a - i;
    const A = SLOTS[i], B = SLOTS[Math.min(i + 1, 4)];
    const s = Math.sign(k) || 0;
    const v = (n: number) => lerp(A[n], B[n], f);
    const b = q.parado ? 0 : Math.sin((q.now / 4600) * Math.PI * 2 + 1.37 * j);
    const op = Math.abs(k) <= 3.3 ? 1 : clamp(1 - (Math.abs(k) - 3.3) / 0.6);
    out.push({
      j, prod: mod(j, N),
      e: {
        // na troca, cada caixa vai em linha reta entre os dois quadros parados: a folga entre elas nunca fica negativa
        x: cx + lerp(distancia(j, base, largura, u, g, fone), distancia(j, base + 1, largura, u, g, fone), t),
        y: cy + v(1) * u - (0.5 * b + 0.5) * BALANCO * u,
        h: lerp(altura(i, u, fone), altura(i + 1, u, fone), f),
        rz: s * v(3) + 0.4 * b, ry: s * v(4), z: -Math.abs(k) * 34 * u, op,
      },
    });
  }
  out.sort((p, q) => Math.abs(q.j - pos) - Math.abs(p.j - pos));
  return out;
}

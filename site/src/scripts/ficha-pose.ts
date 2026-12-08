// Poses da caixa na ficha do produto (#28). Sem DOM, para testar no Node.
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// Pose de cada passo: giro em Y (graus) e escala. Produto em 3/4, Rótulo no verso com zoom,
// Como pedir de volta à frente (giro no sentido contrário), Peso e preço de frente.
export const POSES = [{ ry: -14, s: 1 }, { ry: 180, s: 1.12 }, { ry: 12, s: 0.96 }, { ry: 0, s: 1.04 }];
// Fração da seção fixada para os 4 passos (o resto é o fim, com os enfeites).
export const FIM = 0.86;
export const PASSO = FIM / 4;
// Últimos 35% de cada passo levam à pose seguinte; o resto fica parado.
export function pose(p: number) {
  const x = Math.min(p, FIM) / PASSO, n = Math.min(3, Math.floor(x));
  const t = n === 3 ? 0 : clamp((x - n - 0.65) / 0.35);
  const a = POSES[n], b = POSES[Math.min(3, n + 1)], e = easeInOut(t);
  return { n, ry: lerp(a.ry, b.ry, e), s: lerp(a.s, b.s, e), giro: Math.sin(Math.PI * t) * Math.sign(b.ry - a.ry) };
}


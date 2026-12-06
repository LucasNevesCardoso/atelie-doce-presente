// Cesta de presente: limite de itens e onde cada presente fica dentro da cesta (funções puras, testadas em tests/cesta-arranjo.test.ts).
// Unidades: pixels da arte da cesta (1600×1200, camadas alinhadas). Medidas de conteudo/fotos/oficiais/cesta/cesta-medidas.json.

const POR_FILEIRA = 4;
/** Duas fileiras cheias: a arrumação não comporta mais que isso. */
export const MAX_CESTA = 2 * POR_FILEIRA;
/** Quantos presentes a cesta já mostra quando a seção aparece. */
export const CESTA_INICIAL = 3;

/** Boca da cesta (elipse interna). */
export const ABERTURA = { cx: 800, cy: 455, rx: 616, ry: 151 };
/** Pé da cesta. */
export const BASE_CESTA = 1122;
/** Parte da arte que aparece na página (corta a sobra transparente em volta). */
export const RECORTE = { x: 130, y: 36, w: 1340, h: 1124 };
export const ARTE = { w: 1600, h: 1200 };

/** Borda de cima do aro da frente: o que fica abaixo dela é coberto pela camada da frente. */
export const bordaFrente = (x: number) =>
  ABERTURA.cy + ABERTURA.ry * Math.sqrt(Math.max(0, 1 - ((x - ABERTURA.cx) / ABERTURA.rx) ** 2));
/** Ponto mais baixo da borda de cima entre a e b (a borda desce para o meio da cesta). */
const bordaMaisBaixa = (a: number, b: number) => bordaFrente(Math.min(Math.max(ABERTURA.cx, a), b));

/** x: meio do presente; base: pé do presente; w, h: tamanho; rot: graus (giro em torno do meio da base). */
export interface Lugar { x: number; base: number; w: number; h: number; rot: number; fileira: 0 | 1; z: number }

/** Põe o presente, ou tira se já estiver na cesta. Cesta cheia: não muda e avisa. */
export function alternar(itens: readonly string[], sku: string): { itens: string[]; cheia: boolean } {
  if (itens.includes(sku)) return { itens: itens.filter((s) => s !== sku), cheia: false };
  if (itens.length >= MAX_CESTA) return { itens: [...itens], cheia: true };
  return { itens: [...itens, sku], cheia: false };
}

// Fileira da frente: caixa de até 260×330 com 4 presentes; com menos, maiores. A de trás: 225×300, mais alta.
const ESCALA_FRENTE = [1.45, 1.3, 1.15, 1];
const FRENTE = { w: 260, h: 330, passo: 280, folga: 8, giro: 2.5 };
const TRAS = { w: 225, h: 300, passo: 250, base: 480, sobe: 0.02, giro: 4 };

/** Proporção largura/altura de cada presente, na ordem em que entraram. Devolve o lugar de cada um, na mesma ordem. */
export function arranjoCesta(proporcoes: readonly number[]): Lugar[] {
  const n = Math.min(proporcoes.length, MAX_CESTA);
  const naFrente = Math.min(n, POR_FILEIRA), atras = n - naFrente;
  const esc = ESCALA_FRENTE[naFrente - 1] ?? 1;
  const meio = (i: number, qtd: number, passo: number) => ABERTURA.cx + (i - (qtd - 1) / 2) * passo;
  // giro proporcional à distância do meio: os das pontas se inclinam para fora
  const giro = (x: number, max: number) => (max * (x - ABERTURA.cx)) / (1.5 * FRENTE.passo);
  const caber = (prop: number, w: number, h: number) => { const ww = Math.min(w, h * prop); return { w: ww, h: ww / prop }; };

  return proporcoes.slice(0, n).map((prop, i) => {
    if (i < POR_FILEIRA) {
      const x = meio(i, naFrente, FRENTE.passo * esc);
      const t = caber(prop, FRENTE.w * esc, FRENTE.h * esc);
      const rot = giro(x, FRENTE.giro);
      // a base inteira fica atrás do aro, mesmo no canto que o giro levanta
      const base = bordaMaisBaixa(x - t.w / 2, x + t.w / 2) + FRENTE.folga + (t.w / 2) * Math.sin(Math.abs(rot) * (Math.PI / 180));
      return { x, base, ...t, rot, fileira: 0, z: POR_FILEIRA + 1 + i };
    }
    const j = i - POR_FILEIRA;
    const x = meio(j, atras, TRAS.passo);
    const t = caber(prop, TRAS.w, TRAS.h);
    return { x, base: TRAS.base - TRAS.sobe * Math.abs(x - ABERTURA.cx), ...t, rot: Math.max(-TRAS.giro, Math.min(TRAS.giro, giro(x, TRAS.giro))), fileira: 1, z: 1 + j };
  });
}

/** Retângulo da arte (x, y no canto de cima à esquerda) em % do recorte, para left/top/width/height no CSS. */
export function noRecorte(r: { x: number; y: number; w: number; h: number }) {
  const pct = (v: number) => (v * 100).toFixed(3) + '%';
  return { left: pct((r.x - RECORTE.x) / RECORTE.w), top: pct((r.y - RECORTE.y) / RECORTE.h), width: pct(r.w / RECORTE.w), height: pct(r.h / RECORTE.h) };
}
export const caixaDe = (l: Lugar) => ({ x: l.x - l.w / 2, y: l.base - l.h, w: l.w, h: l.h });
/** As camadas da cesta ocupam a arte inteira. */
export const camadaNoRecorte = noRecorte({ x: 0, y: 0, ...ARTE });

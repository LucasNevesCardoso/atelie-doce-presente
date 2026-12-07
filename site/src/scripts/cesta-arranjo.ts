// Cesta de presente: limite de itens e onde cada presente fica dentro da cesta (funções puras, testadas em tests/cesta-arranjo.test.ts).
// Unidades: pixels da arte da cesta (1600×1200, camadas alinhadas). Medidas de conteudo/fotos/oficiais/cesta/cesta-medidas.json;
// tamanho dos presentes em escala real, de dados/medidas-produtos.csv.

/** Teto de presentes (o contador "N de 8"). Antes dele, a cesta pode encher pelo tamanho dos presentes. */
export const MAX_CESTA = 8;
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

/**
 * Escala real: a boca da cesta mede CESTA_CM (cesta grande de vime). É a menor boca em que o presente mais alto do
 * catálogo (calendário do advento, 28 cm) cabe na fileira de trás sem sair da arte.
 */
export const CESTA_CM = 70;
export const PX_POR_CM = (2 * ABERTURA.rx) / CESTA_CM;
/** Produto sem medida no arquivo de medidas: altura média das caixas do catálogo. */
export const ALTURA_PADRAO_CM = 18;

/** x: meio do presente; base: pé do presente; w, h: tamanho; rot: graus (giro em torno do meio da base). */
export interface Lugar { x: number; base: number; w: number; h: number; rot: number; fileira: 0 | 1; z: number }
/** Proporção largura/altura da foto e altura real da embalagem, em cm. */
export interface Presente { prop: number; alturaCm?: number | null }

// Largura útil de cada fileira na boca da cesta, folga entre presentes e giro máximo nas pontas.
const FRENTE = { largura: 1100, folga: 8, giro: 2.5 };
const TRAS = { largura: 1000, base: 480, sobe: 0.02, giro: 4, teto: RECORTE.y + 4 };
const ENTRE = 14;

const tamanho = (p: Presente) => { const h = (p.alturaCm || ALTURA_PADRAO_CM) * PX_POR_CM; return { w: h * p.prop, h }; };
const ocupa = (ws: readonly number[]) => ws.reduce((a, w) => a + w, 0) + ENTRE * Math.max(0, ws.length - 1);

/** Parte mínima da altura de cada presente que fica à vista (sem nada na frente). */
export const VISIVEL_MIN = 0.4;

/**
 * Em que fileira cada presente vai: os mais baixos na frente (enquanto couberem), os mais altos atrás.
 * `null` = não cabe mais nada.
 */
function fileiras(presentes: readonly Presente[]): (0 | 1)[] | null {
  const t = presentes.map(tamanho), out = new Array<0 | 1>(presentes.length);
  const larg: [number[], number[]] = [[], []];
  let frenteCheia = false;
  for (const i of t.map((_, i) => i).sort((a, b) => t[a].h - t[b].h || a - b)) {
    const f = !frenteCheia && ocupa([...larg[0], t[i].w]) <= FRENTE.largura ? 0 : 1;
    if (f === 1) frenteCheia = true;
    if (f === 1 && ocupa([...larg[1], t[i].w]) > TRAS.largura) return null;
    larg[f].push(t[i].w); out[i] = f;
  }
  return out;
}

/** Lugares na mesma ordem dos presentes, ou `null` se não couberem (largura ou visibilidade). */
function montar(presentes: readonly Presente[]): Lugar[] | null {
  if (presentes.length > MAX_CESTA) return null;
  const f = fileiras(presentes);
  if (!f) return null;
  const t = presentes.map(tamanho), x = new Array<number>(presentes.length);
  for (const k of [0, 1] as const) {
    const idx = t.map((_, i) => i).filter((i) => f[i] === k);
    let cur = ABERTURA.cx - ocupa(idx.map((i) => t[i].w)) / 2;
    for (const i of idx) { x[i] = cur + t[i].w / 2; cur += t[i].w + ENTRE; }
  }
  // giro proporcional à distância do meio: os das pontas se inclinam para fora
  const giro = (xx: number, max: number) => (max * (xx - ABERTURA.cx)) / (FRENTE.largura / 2);
  const folgaGiro = (w: number, rot: number) => (w / 2) * Math.sin(Math.abs(rot) * (Math.PI / 180));
  const out = new Array<Lugar>(presentes.length);
  presentes.forEach((_, i) => {
    if (f[i] !== 0) return;
    const { w, h } = t[i], rot = giro(x[i], FRENTE.giro);
    // a base inteira fica atrás do aro, mesmo no canto que o giro levanta
    const base = bordaMaisBaixa(x[i] - w / 2, x[i] + w / 2) + FRENTE.folga + folgaGiro(w, rot);
    out[i] = { x: x[i], base, w, h, rot, fileira: 0, z: MAX_CESTA + 1 + i };
  });
  for (let i = 0; i < presentes.length; i++) {
    if (f[i] !== 1) continue;
    const { w, h } = t[i], rot = giro(x[i], TRAS.giro);
    // o que cobre este presente: o aro e os da frente que passam na frente dele
    const cobre = Math.min(bordaFrente(x[i]), ...out.filter((l) => l && Math.abs(l.x - x[i]) < (l.w + w) / 2).map((l) => l.base - l.h));
    const normal = TRAS.base - TRAS.sobe * Math.abs(x[i] - ABERTURA.cx);
    // sobe o quanto precisar para mostrar VISIVEL_MIN da altura, sem sair por cima da arte
    const base = Math.min(Math.max(normal, TRAS.teto + h + folgaGiro(w, rot)), cobre + (1 - VISIVEL_MIN) * h);
    if (base - h - folgaGiro(w, rot) < TRAS.teto) return null;
    out[i] = { x: x[i], base, w, h, rot, fileira: 1, z: 1 + i };
  }
  return out;
}
/** Os presentes cabem na cesta em escala real (até MAX_CESTA, cada um com VISIVEL_MIN à vista)? */
export const cabe = (presentes: readonly Presente[]) => montar(presentes) !== null;

/** Põe o presente, ou tira se já estiver na cesta. Cesta cheia (pelo número ou pelo tamanho): não muda e avisa. */
export function alternar(itens: readonly string[], sku: string, cabeNa: (itens: string[]) => boolean = () => true): { itens: string[]; cheia: boolean } {
  if (itens.includes(sku)) return { itens: itens.filter((s) => s !== sku), cheia: false };
  const novos = [...itens, sku];
  if (itens.length >= MAX_CESTA || !cabeNa(novos)) return { itens: [...itens], cheia: true };
  return { itens: novos, cheia: false };
}

/** Lugar de cada presente, na mesma ordem, em escala real. Os que não cabem ficam de fora (a lista sai menor). */
export function arranjoCesta(presentes: readonly Presente[]): Lugar[] {
  let lista = presentes.slice(0, MAX_CESTA), l = montar(lista);
  while (!l) l = montar((lista = lista.slice(0, -1)));
  return l;
}

/** Retângulo da arte (x, y no canto de cima à esquerda) em % do recorte, para left/top/width/height no CSS. */
export function noRecorte(r: { x: number; y: number; w: number; h: number }) {
  const pct = (v: number) => (v * 100).toFixed(3) + '%';
  return { left: pct((r.x - RECORTE.x) / RECORTE.w), top: pct((r.y - RECORTE.y) / RECORTE.h), width: pct(r.w / RECORTE.w), height: pct(r.h / RECORTE.h) };
}
export const caixaDe = (l: Lugar) => ({ x: l.x - l.w / 2, y: l.base - l.h, w: l.w, h: l.h });
/** As camadas da cesta ocupam a arte inteira. */
export const camadaNoRecorte = noRecorte({ x: 0, y: 0, ...ARTE });

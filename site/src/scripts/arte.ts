// Arte provisória das caixas ("foto pendente") até chegarem as fotos oficiais recortadas.
// Não imita embalagem da marca: é uma caixa de presente genérica com etiqueta do ateliê.
import { escapar } from './html.ts';
export interface Foto { x: number; y: number; w: number; h: number; arquivo?: string }
export interface Produto {
  sku: string; nome: string; curto: string; peso: string; linha: string; ocasioes: string[];
  destaque: number; cor: string; foto: Foto | null; descricao: string; preco: number | null;
  /** Preenchidos pela API de preços quando o preço baixou (antigo riscado). */
  precoAnterior?: number | null; descontoPct?: number;
  /** Altura real da embalagem, de dados/medidas-produtos.csv. */
  alturaCm?: number | null;
}
export interface Atlas { src: string; w: number; h: number }

export const BH = 1.35; // altura/largura da caixa provisória
const COR = /^#[0-9a-f]{6}$/i, COR_PADRAO = '#49231a'; // cor fora do formato #rrggbb não entra no SVG

const semEsp = (s: string) => s.toLowerCase().replace(/\s+/g, '');
/** Nome exato da marca já traz o peso ("... 650g"); no card o peso vai em linha própria. */
export const nomeSemPeso = (p: Produto) => (p.peso && semEsp(p.nome).endsWith(semEsp(p.peso)) ? p.nome.replace(/\s*[\d.,]+\s*k?g$/i, '') : p.nome);
/** Para a mensagem do WhatsApp: nome exato + peso só se o nome ainda não tiver. */
export const nomeComPeso = (p: Produto) => (!p.peso || semEsp(p.nome).includes(semEsp(p.peso)) ? p.nome : `${p.nome} (${p.peso})`);

/** Tamanho da foto em "larguras de caixa": cabe em 1,25 × BH, centrada. */
export function dims(p: Produto) {
  if (!p.foto) return { pw: 1, ph: BH };
  const a = p.foto.w / p.foto.h;
  const ph = Math.min(BH, 1.25 / a);
  return { pw: a * ph, ph };
}

/** CSS de recorte do atlas (para o HTML gerado no build). */
export function estiloFoto(f: Foto, a: Atlas) {
  const px = a.w === f.w ? 0 : (f.x / (a.w - f.w)) * 100, py = a.h === f.h ? 0 : (f.y / (a.h - f.h)) * 100;
  return `background-image:url(${a.src});background-size:${(a.w / f.w) * 100}% ${(a.h / f.h) * 100}%;background-position:${px.toFixed(3)}% ${py.toFixed(3)}%;aspect-ratio:${f.w}/${f.h}`;
}

export function carregarImagem(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const im = new Image(); im.decoding = 'async';
    im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src;
  });
}

/** Recorte do atlas num canvas de altura máx. alt px. */
export function recorte(f: Foto, atlas: HTMLImageElement, alt = 560): HTMLCanvasElement {
  const k = Math.min(1, alt / f.h), cv = document.createElement('canvas');
  cv.width = Math.round(f.w * k); cv.height = Math.round(f.h * k);
  cv.getContext('2d')!.drawImage(atlas, f.x, f.y, f.w, f.h, 0, 0, cv.width, cv.height);
  return cv;
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t));
  return '#' + r.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Quebra o nome em até 3 linhas de ~maxCh caracteres. */
export function quebra(txt: string, maxCh = 13): string[] {
  const out: string[] = [];
  let l = '';
  for (const w of txt.split(/\s+/)) {
    if (l && (l + ' ' + w).length > maxCh) { out.push(l); l = w; } else l = l ? l + ' ' + w : w;
  }
  if (l) out.push(l);
  return out.slice(0, 3);
}

/** SVG inline para o card (usa as fontes da página). viewBox 296×400. */
export function svgCaixa(p: Produto): string {
  const c = COR.test(p.cor) ? p.cor : COR_PADRAO, esc = mix(c, '#000000', 0.28), clr = mix(c, '#ffffff', 0.1), tampa = mix(c, '#000000', 0.18);
  const linhas = quebra(p.curto);
  const y0 = 262 - (linhas.length - 1) * 13;
  const nome = linhas.map((l, i) => `<tspan x="148" y="${y0 + i * 26}">${escapar(l)}</tspan>`).join('');
  const id = p.sku.replace(/[^a-z0-9]/gi, '').slice(0, 24);
  return `<svg viewBox="0 0 296 400" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapar(p.nome)}: foto pendente">
<defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${clr}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${esc}"/></linearGradient>
<linearGradient id="f${id}" x1="0" x2="1"><stop offset="0" stop-color="#a8832f"/><stop offset=".45" stop-color="#e9ce9e"/><stop offset="1" stop-color="#b38d3a"/></linearGradient>
<linearGradient id="s${id}" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset=".25" stop-color="#fff" stop-opacity=".08"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient></defs>
<rect x="8" y="8" width="280" height="384" rx="10" fill="url(#g${id})"/>
<rect x="8" y="8" width="280" height="52" rx="10" fill="${tampa}"/><rect x="8" y="58" width="280" height="2" fill="#fff" opacity=".12"/>
<rect x="132" y="8" width="32" height="384" fill="url(#f${id})"/>
<rect x="8" y="112" width="280" height="26" fill="url(#f${id})"/>
<g fill="url(#f${id})" stroke="#8a6a26" stroke-opacity=".35"><path d="M148 124c-20-34-62-40-64-18-2 18 34 22 64 18z"/><path d="M148 124c20-34 62-40 64-18 2 18-34 22-64 18z"/><circle cx="148" cy="124" r="11"/></g>
<rect x="8" y="8" width="280" height="384" rx="10" fill="url(#s${id})"/>
<rect x="44" y="186" width="208" height="160" rx="12" fill="#f6e7d3"/><rect x="51" y="193" width="194" height="146" rx="8" fill="none" stroke="#c9a24a" stroke-opacity=".7"/>
<text x="148" y="218" text-anchor="middle" font-size="15" fill="#c9a24a">✦</text>
<text text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="800" font-size="23" fill="#2e160e">${nome}</text>
<text x="148" y="${y0 + linhas.length * 26 + 2}" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="700" font-size="14" fill="#b5713f">${escapar(p.peso || 'peso a confirmar')}</text>
<text x="148" y="330" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="700" font-size="10" letter-spacing="2" fill="#9a7d6b">FOTO PENDENTE</text>
</svg>`;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function corpo(g: CanvasRenderingContext2D, p: Produto, W: number, H: number) {
  const c = p.cor;
  rr(g, 0, 0, W, H, W * 0.035); g.save(); g.clip();
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, mix(c, '#ffffff', 0.1)); gr.addColorStop(0.55, c); gr.addColorStop(1, mix(c, '#000000', 0.28));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = mix(c, '#000000', 0.18); g.fillRect(0, 0, W, H * 0.13);
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, H * 0.13, W, 2);
  const fita = g.createLinearGradient(W * 0.445, 0, W * 0.555, 0);
  fita.addColorStop(0, '#a8832f'); fita.addColorStop(0.45, '#e9ce9e'); fita.addColorStop(1, '#b38d3a');
  g.fillStyle = fita; g.fillRect(W * 0.445, 0, W * 0.11, H);
  const fh = g.createLinearGradient(0, H * 0.26, 0, H * 0.33);
  fh.addColorStop(0, '#b38d3a'); fh.addColorStop(0.5, '#e9ce9e'); fh.addColorStop(1, '#a8832f');
  g.fillStyle = fh; g.fillRect(0, H * 0.265, W, H * 0.065);
  // brilho lateral
  gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(0.25, 'rgba(255,255,255,.08)'); gr.addColorStop(0.6, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.2)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.restore();
}

function laco(g: CanvasRenderingContext2D, W: number, H: number) {
  const cx = W / 2, cy = H * 0.297, s = W / 296;
  const fita = g.createLinearGradient(cx - 70 * s, 0, cx + 70 * s, 0);
  fita.addColorStop(0, '#a8832f'); fita.addColorStop(0.5, '#e9ce9e'); fita.addColorStop(1, '#b38d3a');
  g.fillStyle = fita; g.strokeStyle = 'rgba(138,106,38,.4)'; g.lineWidth = 1.2 * s;
  for (const d of [-1, 1]) {
    g.beginPath(); g.moveTo(cx, cy);
    g.bezierCurveTo(cx + d * -20 * s * -1, cy - 34 * s, cx + d * 62 * s, cy - 40 * s, cx + d * 64 * s, cy - 18 * s);
    g.bezierCurveTo(cx + d * 66 * s, cy, cx + d * 30 * s, cy + 4 * s, cx, cy);
    g.fill(); g.stroke();
  }
  g.beginPath(); g.arc(cx, cy, 11 * s, 0, Math.PI * 2); g.fill(); g.stroke();
}

/** Frente para textura 3D: a foto recortada (se houver) ou a caixa "foto pendente". */
export function frente(p: Produto, W = 512, atlas: HTMLImageElement | null = null): HTMLCanvasElement {
  if (p.foto && atlas) return recorte(p.foto, atlas, Math.round(W * BH));
  const H = Math.round(W * BH), cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!, s = W / 296;
  corpo(g, p, W, H); laco(g, W, H);
  const lx = 44 * s, ly = H * 0.465, lw = 208 * s, lh = H * 0.40;
  rr(g, lx, ly, lw, lh, 12 * s); g.fillStyle = '#f6e7d3'; g.fill();
  rr(g, lx + 7 * s, ly + 7 * s, lw - 14 * s, lh - 14 * s, 8 * s); g.strokeStyle = 'rgba(201,162,74,.7)'; g.lineWidth = 1.2 * s; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#c9a24a'; g.font = `${15 * s}px Outfit`; g.fillText('✦', W / 2, ly + 32 * s);
  const linhas = quebra(p.curto);
  g.fillStyle = '#2e160e'; g.font = `800 ${23 * s}px Fraunces`;
  const y0 = ly + 76 * s - (linhas.length - 1) * 13 * s;
  linhas.forEach((l, i) => g.fillText(l, W / 2, y0 + i * 26 * s, lw - 24 * s));
  g.fillStyle = '#b5713f'; g.font = `700 ${14 * s}px Outfit`;
  g.fillText(p.peso || 'peso a confirmar', W / 2, y0 + linhas.length * 26 * s + 2 * s);
  g.fillStyle = '#9a7d6b'; g.font = `700 ${10 * s}px Outfit`;
  (g as any).letterSpacing = `${2 * s}px`;
  g.fillText('FOTO PENDENTE', W / 2, ly + lh - 16 * s);
  (g as any).letterSpacing = '0px';
  return cv;
}

function linhas(g: CanvasRenderingContext2D, txt: string, max: number, n: number): string[] {
  const out: string[] = []; let l = '';
  for (const w of txt.split(/\s+/)) {
    const t = l ? l + ' ' + w : w;
    if (l && g.measureText(t).width > max) { out.push(l); l = w; } else l = t;
  }
  if (l) out.push(l);
  if (out.length > n) { out.length = n; out[n - 1] = out[n - 1].replace(/\s*\S*$/, '') + '…'; }
  return out;
}

/** Verso: ficha com nome, peso e descrição da página do produto da marca, sem adjetivos de propaganda; alergênicos sempre "consulte o rótulo". */
export function verso(p: Produto, W = 512): HTMLCanvasElement {
  const H = Math.round(W * BH), cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!, s = W / 296;
  corpo(g, p, W, H);
  const lx = 22 * s, ly = 22 * s, lw = W - 44 * s, lh = H - 44 * s;
  rr(g, lx, ly, lw, lh, 14 * s); g.fillStyle = 'rgba(251,245,236,.97)'; g.fill();
  rr(g, lx + 7 * s, ly + 7 * s, lw - 14 * s, lh - 14 * s, 9 * s); g.strokeStyle = 'rgba(201,162,74,.7)'; g.lineWidth = 1.2 * s; g.stroke();
  const x0 = lx + 22 * s, mw = lw - 44 * s;
  let y = ly + 44 * s;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  (g as any).letterSpacing = `${1.6 * s}px`;
  g.fillStyle = '#b5713f'; g.font = `700 ${9.5 * s}px Outfit`; g.fillText('FICHA DO PRODUTO', x0, y);
  (g as any).letterSpacing = '0px';
  y += 30 * s;
  g.fillStyle = '#2e160e'; g.font = `800 ${21 * s}px Fraunces`;
  for (const l of linhas(g, nomeSemPeso(p), mw, 3)) { g.fillText(l, x0, y); y += 23 * s; }
  y += 2 * s;
  g.fillStyle = '#7e1f28'; g.font = `700 ${13 * s}px Outfit`; g.fillText(p.peso || 'peso a confirmar', x0, y);
  y += 12 * s;
  g.fillStyle = 'rgba(73,35,26,.15)'; g.fillRect(x0, y, mw, 1.2 * s);
  y += 24 * s;
  g.fillStyle = '#33201a';
  const desc = p.descricao || 'Descrição: consulte a página do produto ou o rótulo.';
  // texto da marca inteiro quando couber: reduz a fonte até 11,4 antes de cortar com "…"
  const livre = ly + lh - 98 * s - y;
  let ls: string[] = [], lhD = 19 * s;
  for (const fs of [13.6, 12.8, 12, 11.4]) {
    g.font = `400 ${fs * s}px Outfit`; lhD = fs * 1.4 * s;
    const nl = Math.max(2, Math.floor(livre / lhD));
    ls = linhas(g, desc, mw, nl);
    if (!ls[ls.length - 1].endsWith('…')) break;
  }
  for (const l of ls) { g.fillText(l, x0, y); y += lhD; }
  // rodapé da ficha
  const yb = ly + lh - 70 * s;
  g.fillStyle = 'rgba(126,31,40,.08)'; rr(g, x0 - 8 * s, yb - 22 * s, mw + 16 * s, 34 * s, 8 * s); g.fill();
  g.fillStyle = '#7e1f28'; g.font = `700 ${11 * s}px Outfit`;
  g.fillText('Ingredientes e alergênicos: consulte o rótulo.', x0, yb, mw);
  g.beginPath(); g.arc(x0 + 13 * s, ly + lh - 28 * s, 13 * s, 0, Math.PI * 2); g.fillStyle = '#49231a'; g.fill();
  g.textAlign = 'center'; g.fillStyle = '#f6e7d3'; g.font = `italic ${14 * s}px Instrument`; g.fillText('dp', x0 + 13 * s, ly + lh - 24 * s);
  g.textAlign = 'left'; g.fillStyle = '#2e160e'; g.font = `italic ${14 * s}px Instrument`; g.fillText('Ateliê Doce Presente', x0 + 34 * s, ly + lh - 30 * s);
  g.fillStyle = '#6e5446'; g.font = `400 ${10 * s}px Outfit`; g.fillText('revendedora autorizada Cacau Show', x0 + 34 * s, ly + lh - 17 * s, mw - 34 * s);
  return cv;
}

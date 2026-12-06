// Hero "Destaques": arco de caixas 3D (coreografia adaptada da spec de motion)
// + caixa viajante: a do centro desce para "Por dentro" e pousa no card do catálogo.
import { BH, frente, verso, dims, type Produto } from './arte';
import { reduz, clamp, lerp, glide, entrada, bezier, tween, claro, easeInOut, type Tween } from './motion';
import { palco, cardEstado } from './palco';
import { EVENTO_PRECOS, precoHtml } from './preco';

export interface Est { x: number; y: number; h: number; rz: number; ry: number; rx?: number; z: number; op: number; sx?: number; sy?: number }
export interface Colocada { j: number; prod: number; e: Est }
export interface Render { tipo: 'gl' | 'dom'; resize(): void; desenhar(l: Colocada[]): void; hit(x: number, y: number): number | null; mostrar(v: boolean): void }
export interface ArteGL { frente: HTMLCanvasElement; verso: HTMLCanvasElement; cor: string; foto: boolean; pw: number; ph: number }

// |k|: dx, dy, altura, rz, ry (unidades u, graus)
const SLOTS = [[0, 0, 430, 0, 0], [245, 24, 330, 4, 16], [452, 44, 312, 8, 26], [660, 80, 296, 12, 34], [860, 118, 280, 15, 40]];
const HS = 0.86;
const POOL = 11;
const mod = (a: number, n: number) => ((a % n) + n) % n;

export interface Hero { atual(): Produto; rectCentro(): DOMRect | null; arte(i: number): string; verso(i: number): string; tipo(): 'gl' | 'dom'; entrar(): void }

const mixE = (a: Est, b: Est, t: number): Est => ({
  x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), h: lerp(a.h, b.h, t), rz: lerp(a.rz, b.rz, t), ry: lerp(a.ry, b.ry, t),
  rx: lerp(a.rx ?? 0, b.rx ?? 0, t), z: lerp(a.z, b.z, t), op: lerp(a.op, b.op, t), sx: lerp(a.sx ?? 1, b.sx ?? 1, t), sy: lerp(a.sy ?? 1, b.sy ?? 1, t),
});
// mesmo desenho do @keyframes poke do CSS (500 ms)
function apertao(t: number): [number, number] {
  if (t >= 1 || t < 0) return [1, 1];
  const K: [number, number, number][] = [[0, 1, 1], [0.3, 1.06, 0.93], [0.6, 0.97, 1.04], [1, 1, 1]];
  let i = 0; while (t > K[i + 1][0]) i++;
  const f = (t - K[i][0]) / (K[i + 1][0] - K[i][0]);
  return [lerp(K[i][1], K[i + 1][1], f), lerp(K[i][2], K[i + 1][2], f)];
}

export async function iniciarHero(destaques: Produto[], aoTrocar: (p: Produto) => void, atlas: HTMLImageElement | null = null): Promise<Hero> {
  const N = destaques.length;
  const sec = document.getElementById('destaques')!;
  const arc = sec.querySelector<HTMLElement>('.arc')!;
  const reveal = sec.querySelector<HTMLElement>('.reveal')!;
  const titulo = document.getElementById('titulo')!;
  const info = sec.querySelector<HTMLElement>('.hero-info')!;
  const cont = document.getElementById('contador')!;
  const autoBtn = document.getElementById('auto')!;
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const pd = document.getElementById('por-dentro'), inBar = document.getElementById('inBar'), cat = document.getElementById('catalogo');
  const cardDe = new Map([...document.querySelectorAll<HTMLElement>('.card[data-sku]')].map((c) => [c.dataset.sku!, c]));
  let live: HTMLElement | null = null;

  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  await Promise.all(['800 40px Fraunces', '700 20px Outfit', '400 14px Outfit', 'italic 30px Instrument'].map((f) => document.fonts.load(f).catch(() => null)));
  const fone0 = innerWidth < 820;
  const W = fone0 ? 384 : 512;
  const artes: ArteGL[] = destaques.map((p) => {
    const foto = !!(p.foto && atlas);
    return { frente: frente(p, W, atlas), verso: verso(p, fone0 ? 576 : 640), cor: p.cor, foto, ...dims(foto ? p : { ...p, foto: null }) };
  });
  const urls: string[] = artes.map((a) => a.frente.toDataURL('image/png'));
  const versos: string[] = [];

  // ---------- escolhe o renderizador ----------
  const nav = navigator as any;
  const fraco = reduz || nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory <= 2);
  let render: Render | null = null;
  const domRender = (): Render => { const r = criarDOM(sec, urls, artes, POOL); document.documentElement.dataset.render = 'dom'; limparLive(); return r; };
  if (!fraco && temWebGL()) {
    try {
      const { criarGL } = await import('./hero-gl');
      render = criarGL(canvas, artes, POOL, () => { render?.mostrar(false); render = domRender(); });
    } catch { render = null; }
  }
  if (!render) { canvas.classList.add('off'); render = domRender(); }
  document.documentElement.dataset.render = render.tipo;

  // ---------- estado ----------
  let pos = reduz ? 0 : -2.6, alvo = 0, tw: Tween | null = null;
  let ultimo = performance.now(), auto = !reduz, visivel = 1, entrou = false, p1 = 0;
  let ultimoLayout: Colocada[] = [];
  let atualIdx = 0;

  function layout(now: number): Colocada[] {
    const r = sec.getBoundingClientRect();
    const vw = innerWidth, H = r.height, fone = vw < 820;
    const u = fone ? Math.min(vw / 560, H / 1000) : Math.min(vw / 1440, innerHeight / 900);
    const spread = fone ? 1.02 : 1;
    const cx = vw / 2, cy = r.top + (fone ? (H < 700 ? 0.37 : 0.4) * H : H / 2 - 78 * u);
    const base = Math.floor(pos), out: Colocada[] = [];
    for (let j = base - 5; j <= base + 5; j++) {
      const k = j - pos, a = Math.min(Math.abs(k), 4), i = Math.floor(a), f = a - i;
      const A = SLOTS[i], B = SLOTS[Math.min(i + 1, 4)];
      const s = Math.sign(k) || 0;
      const v = (n: number) => lerp(A[n], B[n], f);
      const b = reduz ? 0 : Math.sin((now / 4600) * Math.PI * 2 + 1.37 * j);
      const op = Math.abs(k) <= 3.3 ? 1 : clamp(1 - (Math.abs(k) - 3.3) / 0.6);
      out.push({
        j, prod: mod(j, N),
        e: {
          x: cx + s * v(0) * u * spread,
          y: cy + v(1) * u - (0.5 * b + 0.5) * 9 * u,
          h: v(2) * u * HS, rz: s * v(3) + 0.4 * b, ry: s * v(4), z: -Math.abs(k) * 34 * u, op,
        },
      });
    }
    out.sort((p, q) => Math.abs(q.j - pos) - Math.abs(p.j - pos));
    return out;
  }

  // ---------- caixa viajante (só WebGL) ----------
  function limparLive() { live?.classList.remove('live'); live = null; }
  function estB(): Est | null {
    if (!inBar) return null;
    const rb = inBar.getBoundingClientRect();
    return { x: rb.left + rb.width / 2, y: rb.top + rb.height / 2 + palco.bob, h: rb.height, rz: palco.rz, ry: palco.ry, rx: 0, z: 0, op: 1, sx: palco.s, sy: palco.s };
  }
  function estC(prod: number, B: Est, now: number): { e: Est; card: HTMLElement | null } {
    const card = cardDe.get(destaques[prod].sku) || null;
    const pk = card?.querySelector<HTMLElement>('.pk');
    if (!card || !pk || card.hidden || card.classList.contains('sumindo')) return { e: { ...B, op: 0 }, card: null };
    const rc = pk.getBoundingClientRect();
    const st = cardEstado.get(card);
    const [sx, sy] = apertao(st ? (now - st.poke) / 500 : 2);
    const giro = Math.round(B.ry / 360) * 360;
    return {
      e: { x: rc.left + rc.width / 2, y: rc.top + rc.height / 2, h: (rc.height * BH) / artes[prod].ph, rz: 0, ry: giro + (st?.ty ?? 0), rx: st?.tx ?? 0, z: 0, op: 1, sx, sy },
      card,
    };
  }

  // ---------- laço ----------
  let revealAnim: { t0: number; cor: string } | null = null;
  function quadro(now: number) {
    const r = sec.getBoundingClientRect();
    const vh = innerHeight;
    const naTela = r.bottom > 0 && r.top < vh;
    const gl = render!.tipo === 'gl';
    p1 = gl && pd && inBar ? clamp(1 - pd.getBoundingClientRect().top / vh) : 0;
    const p3 = p1 > 0 && cat ? clamp((vh - cat.getBoundingClientRect().top) / (0.7 * vh)) : 0;
    let viaja = false, novoLive: HTMLElement | null = null;
    if (naTela || p1 > 0) {
      const lista = layout(now);
      if (p1 > 0) {
        const jc = Math.round(alvo);
        const cur = lista.find((l) => l.j === jc)!;
        const fade = 1 - clamp(1.6 * p1);
        for (const l of lista) if (l !== cur) l.e.op *= fade;
        const B = estB()!;
        let e = mixE(cur.e, B, easeInOut(p1));
        if (p3 > 0) {
          const C = estC(cur.prod, B, now);
          e = mixE(B, C.e, easeInOut(p3));
          novoLive = C.card;
        }
        cur.e = e;
        viaja = e.op > 0.01 && e.y + e.h > -40 && e.y - e.h < vh + 40;
      }
      if (naTela || viaja) { ultimoLayout = lista; render!.desenhar(lista); }
    }
    if (novoLive !== live) { live?.classList.remove('live'); novoLive?.classList.add('live'); live = novoLive; }
    render!.mostrar(naTela || viaja);
    if (revealAnim) passoReveal(now, r);
    if (auto && entrou && !arrastando && p1 < 0.02 && visivel >= 0.6 && document.visibilityState === 'visible' && now - ultimo > 3200) {
      ultimo = now; ir(alvo + 1);
    }
    requestAnimationFrame(quadro);
  }

  // ---------- troca de cor (círculo com borda suave) ----------
  function passoReveal(now: number, r: DOMRect) {
    if (!revealAnim) return;
    const t = clamp((now - revealAnim.t0) / 420);
    const fone = innerWidth < 820;
    const u = fone ? Math.min(innerWidth / 560, r.height / 1000) : Math.min(innerWidth / 1440, innerHeight / 900);
    const cx = innerWidth / 2, cy = fone ? (r.height < 700 ? 0.37 : 0.4) * r.height : r.height / 2 - 78 * u;
    const R = 1.45 * Math.max(Math.hypot(cx, cy), Math.hypot(cx, r.height - cy));
    const rad = R * glide(t), fe = Math.max(60, 0.35 * rad);
    const m = `radial-gradient(circle at ${cx}px ${cy}px, #000 ${Math.max(0, rad - fe)}px, transparent ${rad}px)`;
    reveal.style.maskImage = m; (reveal.style as any).webkitMaskImage = m;
    if (t >= 1) fimReveal();
  }
  function fimReveal() {
    if (!revealAnim) return;
    definirCor(revealAnim.cor);
    reveal.style.removeProperty('--rv'); reveal.style.maskImage = ''; (reveal.style as any).webkitMaskImage = '';
    revealAnim = null;
  }
  function definirCor(c: string) {
    document.documentElement.style.setProperty('--flav', c);
    document.documentElement.classList.toggle('pale', claro(c));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
  }

  // ---------- título letra a letra ----------
  function montar(txt: string) {
    const cam = document.createElement('span');
    cam.className = 'camada';
    cam.innerHTML = txt.split(' ').map((w) => `<span class="w">${[...w].map((l) => `<span class="l">${l}</span>`).join('')}</span>`).join(' ');
    return cam;
  }
  const medidor = document.createElement('canvas');
  function ajustarTitulo() {
    const fone = innerWidth < 820;
    const p = destaques[atualIdx];
    const ctx = medidor.getContext('2d')!;
    ctx.font = '800 100px Fraunces';
    if (fone) {
      const maior = Math.max(...p.curto.split(' ').map((w) => ctx.measureText(w).width));
      const base = Math.min(60, Math.max(36, innerWidth * 0.11));
      titulo.style.fontSize = Math.min(base, ((innerWidth - 36) * 100) / maior) + 'px';
    } else {
      const u = Math.min(innerWidth / 1440, innerHeight / 900);
      const w = ctx.measureText(p.curto).width;
      titulo.style.fontSize = Math.min(92 * u, (780 * u * 100) / w) + 'px';
    }
  }
  function trocarTitulo(txt: string, dir: number) {
    const velhas = [...titulo.querySelectorAll<HTMLElement>('.camada')];
    titulo.setAttribute('aria-label', txt);
    const nova = montar(txt);
    titulo.appendChild(nova);
    ajustarTitulo();
    if (reduz) { velhas.forEach((v) => v.remove()); return; }
    velhas.forEach((v) => {
      v.querySelectorAll<HTMLElement>('.l').forEach((l, i) => l.animate(
        [{ transform: 'none', opacity: 1 }, { transform: `translateY(${-110 * dir}%)`, opacity: 0 }],
        { duration: 300, delay: i * 11, easing: 'cubic-bezier(.45,0,.75,.3)', fill: 'forwards' }));
      setTimeout(() => v.remove(), 300 + 11 * 40);
    });
    nova.querySelectorAll<HTMLElement>('.l').forEach((l, i) => l.animate(
      [{ transform: `translateY(${110 * dir}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 620, delay: 120 + i * 22, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  }
  function crossfade(el: HTMLElement, html: string) {
    if (reduz) { el.innerHTML = html; return; }
    el.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-10px)', opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
    setTimeout(() => {
      el.innerHTML = html;
      el.animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
    }, 280);
  }
  const infoHtml = (p: Produto) => `${p.peso ? p.peso + ' · ' : ''}${precoHtml(p)}`;
  const mostrarPreco = () => { info.innerHTML = infoHtml(destaques[atualIdx]); };
  mostrarPreco(); // os preços podem ter chegado antes deste módulo
  document.addEventListener(EVENTO_PRECOS, mostrarPreco);

  function trocar(idx: number, dir: number) {
    if (idx === atualIdx) return;
    atualIdx = idx;
    const p = destaques[idx];
    if (revealAnim) fimReveal();
    if (reduz) definirCor(p.cor);
    else { reveal.style.setProperty('--rv', p.cor); revealAnim = { t0: performance.now(), cor: p.cor }; }
    trocarTitulo(p.curto, dir);
    crossfade(cont, `${String(idx + 1).padStart(2, '0')}<small>/${String(N).padStart(2, '0')}</small>`);
    crossfade(info, infoHtml(p));
    aoTrocar(p);
  }

  // ---------- movimento ----------
  function ir(para: number, msMin?: number) {
    tw?.cancel();
    const de = pos, dist = Math.abs(para - de);
    alvo = para;
    const ms = msMin ?? 650 + 160 * Math.max(0, Math.round(dist) - 1);
    const novo = mod(Math.round(para), N), dir = para >= de ? 1 : -1;
    let disparou = false;
    tw = tween(ms, glide, (v, t) => {
      pos = lerp(de, para, v);
      if (!disparou && t >= 0.12) { disparou = true; trocar(novo, dir); }
    }, () => { if (!disparou) trocar(novo, dir); });
  }

  // arrastar / tocar
  let arrastando = false, x0 = 0, pos0 = 0, px = 0, pt = 0, vel = 0, apertado = false, idPtr = -1;
  const slotPx = () => {
    const fone = innerWidth < 820, r = sec.getBoundingClientRect();
    const u = fone ? Math.min(innerWidth / 560, r.height / 1000) : Math.min(innerWidth / 1440, innerHeight / 900);
    return 245 * u * (fone ? 1.02 : 1);
  };
  arc.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    apertado = true; idPtr = e.pointerId; x0 = px = e.clientX; pt = performance.now(); pos0 = pos; vel = 0; ultimo = performance.now();
  });
  arc.addEventListener('pointermove', (e) => {
    if (!apertado) {
      if (e.pointerType === 'mouse' && render) arc.style.cursor = render.hit(e.clientX, e.clientY) !== null ? 'pointer' : 'grab';
      return;
    }
    const dx = e.clientX - x0;
    if (!arrastando && Math.abs(dx) > 6) {
      arrastando = true; tw?.cancel(); arc.setPointerCapture(idPtr); document.body.classList.add('dragging'); pos0 = pos; x0 = e.clientX;
    }
    if (arrastando) {
      const now = performance.now();
      const nv = -(e.clientX - px) / slotPx() / Math.max(1, now - pt);
      vel = lerp(vel, nv, 0.4); px = e.clientX; pt = now;
      pos = pos0 - (e.clientX - x0) / slotPx();
      ultimo = now;
    }
  });
  const soltar = (cancel: boolean) => (e: PointerEvent) => {
    if (!apertado) return;
    apertado = false;
    if (arrastando) {
      arrastando = false; document.body.classList.remove('dragging');
      if (cancel && Math.abs(pos - Math.round(pos)) < 0.02) return;
      const para = Math.round(pos + clamp(vel * 220, -2, 2));
      ir(para, Math.max(380, 650 * Math.min(1, Math.abs(para - pos) + 0.35)));
    } else if (!cancel) {
      const j = render!.hit(e.clientX, e.clientY);
      if (j !== null && j !== Math.round(alvo)) ir(j);
    }
    ultimo = performance.now();
  };
  arc.addEventListener('pointerup', soltar(false));
  arc.addEventListener('pointercancel', soltar(true));
  document.getElementById('proximo')!.addEventListener('click', () => { ultimo = performance.now(); ir(alvo + 1); });
  addEventListener('keydown', (e) => {
    if (visivel < 0.5 || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'ArrowRight') { ultimo = performance.now(); ir(alvo + 1); }
    if (e.key === 'ArrowLeft') { ultimo = performance.now(); ir(alvo - 1); }
  });
  const setAuto = (v: boolean) => {
    auto = v; autoBtn.setAttribute('aria-pressed', String(v));
    autoBtn.querySelector('.anel')!.innerHTML = v
      ? '<svg viewBox="0 0 10 10"><rect x="1.5" y="1" width="2.4" height="8" rx="1" fill="currentColor"/><rect x="6.1" y="1" width="2.4" height="8" rx="1" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 10 10"><path d="M2.5 1.2v7.6L8.8 5z" fill="currentColor"/></svg>';
  };
  setAuto(auto);
  autoBtn.addEventListener('click', () => { setAuto(!auto); ultimo = performance.now(); });
  new IntersectionObserver((es) => { visivel = es[0].intersectionRatio; }, { threshold: [0, 0.5, 0.6, 1] }).observe(sec);
  addEventListener('resize', () => { render?.resize(); ajustarTitulo(); });

  ajustarTitulo();
  requestAnimationFrame(quadro);

  return {
    atual: () => destaques[atualIdx],
    arte: (i) => urls[i],
    verso: (i) => (versos[i] ||= artes[i].verso.toDataURL('image/png')),
    tipo: () => render!.tipo,
    rectCentro() {
      const c = ultimoLayout.find((l) => l.j === Math.round(alvo));
      if (!c) return null;
      const a = artes[c.prod], s = c.e.h / BH;
      return new DOMRect(c.e.x - (a.pw * s) / 2, c.e.y - (a.ph * s) / 2, a.pw * s, a.ph * s);
    },
    entrar() {
      sec.classList.add('in');
      entrou = true; ultimo = performance.now();
      if (reduz) { pos = 0; return; }
      tw = tween(1700, entrada, (v) => { pos = lerp(-2.6, 0, v); });
    },
  };
}

function temWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// ---------- reserva em CSS 3D (sem Three.js) ----------
function criarDOM(sec: HTMLElement, urls: string[], artes: ArteGL[], pool: number): Render {
  const box = document.createElement('div');
  box.className = 'dom-arc';
  sec.insertBefore(box, sec.querySelector('.arc'));
  const els = Array.from({ length: pool }, () => {
    const d = document.createElement('div'); d.className = 'cx';
    const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; d.appendChild(img); box.appendChild(d);
    return { d, img, prod: -1 };
  });
  let rects: { j: number; x: number; y: number; w: number; h: number; k: number }[] = [];
  return {
    tipo: 'dom',
    resize() {},
    desenhar(lista) {
      const top = sec.getBoundingClientRect().top;
      const D = Math.min(2200, Math.max(1000, 1500 * Math.min(innerWidth / 1440, innerHeight / 900)));
      box.style.perspective = D + 'px';
      box.style.perspectiveOrigin = `${innerWidth / 2}px ${innerHeight / 2 - top}px`;
      rects = [];
      els.forEach((el, i) => {
        const it = lista[i];
        if (!it || it.e.op <= 0.01) { el.d.style.visibility = 'hidden'; return; }
        const { e } = it;
        if (el.prod !== it.prod) { el.prod = it.prod; el.img.src = urls[it.prod]; }
        const s = e.h / BH, w = artes[it.prod].pw * s, h = artes[it.prod].ph * s;
        el.d.style.visibility = 'visible';
        el.d.style.width = w + 'px'; el.d.style.height = h + 'px';
        el.d.style.opacity = String(e.op);
        el.d.style.zIndex = String(i);
        el.d.style.transform = `translate3d(${e.x - w / 2}px, ${e.y - top - h / 2}px, ${e.z}px) rotateZ(${e.rz}deg) rotateY(${e.ry}deg)`;
        rects.push({ j: it.j, x: e.x - w / 2, y: e.y - h / 2, w, h, k: i });
      });
    },
    hit(x, y) {
      const r = [...rects].reverse().find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
      return r ? r.j : null;
    },
    mostrar(v) { box.style.visibility = v ? 'visible' : 'hidden'; },
  };
}

// Curvas e tween próprios (valores da spec de motion; ~1 KB). O GSAP entra só na cesta (cesta.ts).
export const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** cubic-bezier(x1,y1,x2,y2) resolvido por quadro, igual ao CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-6) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    for (let i = 0; i < 20 && Math.abs(sx(t) - x) > 1e-6; i++) {
      if (sx(t) < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

export const glide = bezier(0.25, 0.75, 0.2, 1); // slide do arco
export const entrada = bezier(0.16, 1, 0.3, 1); // entrada do hero
export const voo = bezier(0.5, 0, 0.2, 1);

export interface Tween { cancel(): void; done: boolean }

/** Tween por requestAnimationFrame. onUpdate recebe o valor com curva aplicada. */
export function tween(ms: number, curva: (t: number) => number, onUpdate: (v: number, t: number) => void, onEnd?: () => void): Tween {
  const t0 = performance.now();
  const tw: Tween = { done: false, cancel() { tw.done = true; } };
  if (ms <= 0 || reduz) { onUpdate(1, 1); tw.done = true; onEnd?.(); return tw; }
  const passo = (now: number) => {
    if (tw.done) return;
    const t = clamp((now - t0) / ms);
    onUpdate(curva(t), t);
    if (t < 1) requestAnimationFrame(passo);
    else { tw.done = true; onEnd?.(); }
  };
  requestAnimationFrame(passo);
  return tw;
}

/** Revela quando entra na tela (uma vez). */
export function aoVer(el: Element, fn: () => void, limiar = 0.18) {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { fn(); io.disconnect(); }
  }, { threshold: limiar });
  io.observe(el);
}

/** Luminância relativa → cor clara pede texto escuro. */
export function claro(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.45;
}

export function mistura(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const r = [16, 8, 0].map((s) => Math.round(lerp(ch(pa, s), ch(pb, s), t)));
  return '#' + r.map((v) => v.toString(16).padStart(2, '0')).join('');
}

// Escapes para montar HTML com texto dos dados (nome, peso, cor). Usado no build (Astro) e no navegador.

const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Texto → seguro dentro de HTML e de atributo entre aspas. */
export const escapar = (t: string) => String(t).replace(/[&<>"']/g, (c) => ENTIDADES[c]);

/** Uma palavra por span (revelação palavra a palavra). */
export const palavras = (t: string) => t.split(' ').map((w) => `<span class="pal">${escapar(w)}</span>`).join(' ');

/** Uma letra por span, palavras inteiras sem quebra (título do hero). */
export const letras = (t: string) =>
  t.split(' ').map((w) => `<span class="w">${[...w].map((l) => `<span class="l">${escapar(l)}</span>`).join('')}</span>`).join(' ');

/** JSON para <script type="application/json">: nenhum "<", então "</script>" nos dados não fecha o bloco. */
export const jsonParaScript = (x: unknown) => JSON.stringify(x).replace(/</g, '\\u003c');

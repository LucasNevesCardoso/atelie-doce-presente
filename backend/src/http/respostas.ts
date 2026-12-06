import type { OutgoingHttpHeaders, ServerResponse } from 'node:http';

export type Cabecalhos = OutgoingHttpHeaders;

/**
 * Valem para tudo que o servidor responde. Os mesmos valores estão em site/public/_headers (Cloudflare Pages);
 * o teste "cabeçalhos de segurança do site" compara os dois.
 * HSTS sem preload: o preload é difícil de desfazer e depende de aprovação.
 */
export const CABECALHOS_BASE: Cabecalhos = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Único domínio de fora que o painel carrega: o captcha do Cloudflare (script e o quadro dele). */
const CAPTCHA = 'https://challenges.cloudflare.com';

/**
 * Painel administrativo: só recursos do próprio servidor (e o captcha), sem iframe, sem cache, fora de buscadores.
 * no-referrer: o endereço secreto do painel não vai no Referer (nem para o captcha, que é de outro domínio).
 */
export const CABECALHOS_PAINEL: Cabecalhos = {
  'Content-Security-Policy':
    `default-src 'self'; script-src 'self' ${CAPTCHA}; frame-src ${CAPTCHA}; style-src 'self'; img-src 'self' data:; ` +
    "font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/**
 * Site público: só scripts do próprio site (sem eval nem script em linha), imagens data: para o atlas e a arte,
 * estilo em linha (atributos style do Astro), nenhum iframe. A API de preços é da mesma origem quando o backend serve o site.
 */
export const CABECALHOS_SITE: Cabecalhos = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
    "connect-src 'self'; worker-src 'none'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  'X-Frame-Options': 'DENY',
};

export function enviar(res: ServerResponse, status: number, corpo: string | Buffer, tipo: string, extras: Cabecalhos = {}): void {
  const dados = typeof corpo === 'string' ? Buffer.from(corpo) : corpo;
  res.writeHead(status, { ...CABECALHOS_BASE, 'Content-Type': tipo, 'Content-Length': dados.length, ...extras });
  res.end(dados);
}

export function enviarJson(res: ServerResponse, status: number, corpo: unknown, extras: Cabecalhos = {}): void {
  enviar(res, status, JSON.stringify(corpo), 'application/json; charset=utf-8', extras);
}

export function enviarVazio(res: ServerResponse, status: number, extras: Cabecalhos = {}): void {
  res.writeHead(status, { ...CABECALHOS_BASE, ...extras });
  res.end();
}

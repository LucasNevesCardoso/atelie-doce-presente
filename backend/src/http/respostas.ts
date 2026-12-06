import type { OutgoingHttpHeaders, ServerResponse } from 'node:http';

export type Cabecalhos = OutgoingHttpHeaders;

/** Valem para tudo que o servidor responde. */
export const CABECALHOS_BASE: Cabecalhos = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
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

/** Site público: ninguém o coloca dentro de um iframe de outro domínio. */
export const CABECALHOS_SITE: Cabecalhos = {
  'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  'X-Frame-Options': 'SAMEORIGIN',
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

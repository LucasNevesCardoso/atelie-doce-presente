import type { IncomingMessage } from 'node:http';

/** Erro que já sabe qual status HTTP devolver. */
export class ErroHttp extends Error {
  override name = 'ErroHttp';
  readonly status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

/** Lê o corpo JSON com limite de tamanho. Exige Content-Type JSON (bloqueia formulário de outro site). */
export async function lerJson(req: IncomingMessage, limiteBytes: number): Promise<Record<string, unknown>> {
  const tipo = String(req.headers['content-type'] ?? '');
  if (!tipo.toLowerCase().startsWith('application/json')) throw new ErroHttp(415, 'Envie JSON.');
  if (Number(req.headers['content-length'] ?? 0) > limiteBytes) throw new ErroHttp(413, 'Arquivo grande demais.');

  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of req) {
    total += (parte as Buffer).length;
    if (total > limiteBytes) throw new ErroHttp(413, 'Arquivo grande demais.');
    partes.push(parte as Buffer);
  }
  try {
    const valor: unknown = JSON.parse(Buffer.concat(partes).toString('utf8'));
    if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) throw new Error();
    return valor as Record<string, unknown>;
  } catch {
    throw new ErroHttp(400, 'JSON inválido.');
  }
}

export function textoDoCampo(corpo: Record<string, unknown>, campo: string): string {
  const valor = corpo[campo];
  return typeof valor === 'string' ? valor : '';
}

export function lerCookies(req: IncomingMessage): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const par of String(req.headers.cookie ?? '').split(';')) {
    const i = par.indexOf('=');
    if (i <= 0) continue;
    try {
      cookies.set(par.slice(0, i).trim(), decodeURIComponent(par.slice(i + 1).trim()));
    } catch {
      // cookie malformado: ignora
    }
  }
  return cookies;
}

export function ipDe(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'desconhecido';
}

/**
 * Proteção contra CSRF: pedido que muda dados só vale se vier da mesma origem.
 * (O cookie também é SameSite=Strict; isto é a segunda trava.)
 */
export function mesmaOrigem(req: IncomingMessage): boolean {
  const origem = req.headers.origin;
  if (!origem) return req.headers['sec-fetch-site'] === undefined || req.headers['sec-fetch-site'] === 'same-origin';
  try {
    return new URL(origem).host === req.headers.host;
  } catch {
    return false;
  }
}

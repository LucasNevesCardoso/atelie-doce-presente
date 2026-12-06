import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export interface ArquivoEstatico {
  readonly conteudo: Buffer;
  readonly tipo: string;
}

/**
 * Lê um arquivo de dentro de `raiz` a partir do caminho da URL.
 * Devolve null para qualquer coisa fora da pasta, oculta, de tipo não listado ou inexistente.
 */
export async function lerEstatico(raiz: string, caminhoUrl: string): Promise<ArquivoEstatico | null> {
  let relativo: string;
  try {
    relativo = decodeURIComponent(caminhoUrl);
  } catch {
    return null;
  }
  if (relativo.includes('\0')) return null;
  if (relativo === '' || relativo.endsWith('/')) relativo += 'index.html';

  const base = resolve(raiz);
  const alvo = resolve(base, normalize(relativo).replace(/^([/\\])+/, ''));
  if (!alvo.startsWith(base + sep)) return null;
  if (alvo.slice(base.length).split(/[/\\]/).some((parte) => parte.startsWith('.'))) return null;

  const tipo = TIPOS[extname(alvo).toLowerCase()];
  if (!tipo) return null;
  try {
    if (!(await stat(alvo)).isFile()) return null;
    return { conteudo: await readFile(join(alvo)), tipo };
  } catch {
    return null;
  }
}

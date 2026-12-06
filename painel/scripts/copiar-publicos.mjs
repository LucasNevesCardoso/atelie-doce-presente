// Copia public/ (HTML, CSS, ícone) para dist/ depois que o TypeScript compila os scripts.
import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(`${raiz}/dist`, { recursive: true });
cpSync(`${raiz}/public`, `${raiz}/dist`, { recursive: true });
console.log('Painel pronto em painel/dist');

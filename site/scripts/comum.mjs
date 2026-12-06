// Funções usadas por gerar-dados.mjs e sincronizar-assets.mjs.
import { readFileSync } from 'node:fs';

// Enfeites da "tempestade": texturas registradas (desenho próprio do Criador, nunca produto).
export const TEXTURAS = ['amendoa-de-cacau-a', 'amendoa-de-cacau-b', 'avela', 'raspas-de-chocolate', 'estrela-dourada-a', 'estrela-dourada-b'];

export const lerTexto = (p) => readFileSync(p, 'utf8').replace(/^﻿/, '');

export function lerCsv(texto) {
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((x) => x.trim() !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); if (linha.some((x) => x.trim())) linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return resto.map((l) => Object.fromEntries(cab.map((k, i) => [k.trim(), (l[i] ?? '').trim()])));
}

// Arquivos listados na 1ª coluna de uma tabela Markdown de registro (fontes.md / FONTES.md).
export function arquivosRegistrados(texto) {
  const s = new Set();
  for (const l of texto.split(/\r?\n/)) {
    const cel = l.split('|').map((x) => x.trim()).filter(Boolean);
    if (cel.length >= 3 && !/^-+$/.test(cel[0]) && cel[0] !== 'arquivo') s.add(cel[0].replace(/`/g, ''));
  }
  return s;
}

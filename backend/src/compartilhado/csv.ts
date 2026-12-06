import { ErroValidacao } from '../dominio/erros.ts';

export type Delimitador = ',' | ';';

/**
 * Lê CSV (RFC 4180) vindo do Excel ou do Google Planilhas.
 * Detecta "," ou ";" pela primeira linha, aceita BOM, CRLF e campos entre aspas. Mantém linhas vazias (a numeração bate com a do arquivo).
 */
export function lerCsv(texto: string): string[][] {
  const conteudo = texto.replace(/^﻿/, '');
  const delimitador = detectarDelimitador(conteudo);
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let entreAspas = false;

  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo[i];
    if (entreAspas) {
      if (c !== '"') campo += c;
      else if (conteudo[i + 1] === '"') { campo += '"'; i++; }
      else entreAspas = false;
      continue;
    }
    if (c === '"' && campo === '') entreAspas = true;
    else if (c === delimitador) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && conteudo[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (entreAspas) throw new ErroValidacao('planilha com aspas sem fechar');
  linha.push(campo); linhas.push(linha);

  return linhas;
}

export function detectarDelimitador(texto: string): Delimitador {
  const primeira = texto.split(/\r?\n/, 1)[0] ?? '';
  const contar = (d: string) => primeira.split(d).length - 1;
  return contar(';') > contar(',') ? ';' : ',';
}


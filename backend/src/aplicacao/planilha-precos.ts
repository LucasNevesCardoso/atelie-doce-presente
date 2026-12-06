import { lerCsv } from '../compartilhado/csv.ts';
import { lerXlsx } from '../compartilhado/xlsx.ts';
import { ErroValidacao } from '../dominio/erros.ts';

export const MAXIMO_LINHAS = 2000;

/** Uma linha da planilha como veio, ainda sem validar valores. */
export interface LinhaPlanilha {
  /** Posição da linha na planilha (o cabeçalho é a linha 1). */
  readonly numero: number;
  /** Código do produto, em minúsculas. É a chave da importação. */
  readonly codigo: string;
  readonly nome: string;
  readonly peso: string;
  readonly preco: string;
  readonly validade: string;
}

type Coluna = 'codigo' | 'nome' | 'peso' | 'preco' | 'validade';

// Nomes aceitos no cabeçalho (sem acento, minúsculo). O primeiro é o do modelo oficial.
const NOMES_DE_COLUNA: Record<Coluna, readonly string[]> = {
  codigo: ['codigo', 'sku', 'cod', 'codigo_do_produto'],
  nome: ['produto', 'nome'],
  peso: ['peso'],
  preco: ['preco_venda', 'preco', 'valor', 'preco_de_venda'],
  validade: ['valido_ate', 'validade', 'valida_ate'],
};

/** Lê o arquivo enviado: Excel (.xlsx) ou CSV (UTF-8 ou Windows-1252, "," ou ";"). */
export function lerPlanilhaDePrecos(arquivo: Uint8Array): LinhaPlanilha[] {
  const bytes = Buffer.from(arquivo.buffer, arquivo.byteOffset, arquivo.byteLength);
  const tabela = ehZip(bytes) ? lerXlsx(bytes) : lerCsv(decodificarTexto(bytes));
  return linhasDaTabela(tabela);
}

export function linhasDaTabela(tabela: readonly (readonly string[])[]): LinhaPlanilha[] {
  const indiceCabecalho = tabela.findIndex((l) => l.some((v) => v.trim() !== ''));
  if (indiceCabecalho < 0) throw new ErroValidacao('a planilha está vazia');
  const posicao = localizarColunas(tabela[indiceCabecalho]!);
  const valor = (linha: readonly string[], coluna: Coluna) => {
    const i = posicao[coluna];
    return i === undefined ? '' : (linha[i] ?? '').trim();
  };

  const linhas = tabela
    .map((linha, i) => ({ linha, numero: i + 1 }))
    .slice(indiceCabecalho + 1)
    .filter(({ linha }) => linha.some((v) => v.trim() !== ''));
  if (linhas.length === 0) throw new ErroValidacao('a planilha não tem nenhuma linha de preço');
  if (linhas.length > MAXIMO_LINHAS) throw new ErroValidacao(`a planilha passa de ${MAXIMO_LINHAS} linhas`);

  return linhas.map(({ linha, numero }) => ({
    numero,
    codigo: valor(linha, 'codigo').toLowerCase(),
    nome: valor(linha, 'nome'),
    peso: valor(linha, 'peso'),
    preco: valor(linha, 'preco'),
    validade: valor(linha, 'validade'),
  }));
}

function localizarColunas(cabecalho: readonly string[]): Partial<Record<Coluna, number>> {
  const normalizados = cabecalho.map(normalizarCabecalho);
  const posicao: Partial<Record<Coluna, number>> = {};
  for (const coluna of Object.keys(NOMES_DE_COLUNA) as Coluna[]) {
    const i = normalizados.findIndex((n) => NOMES_DE_COLUNA[coluna].includes(n));
    if (i >= 0) posicao[coluna] = i;
  }
  if (posicao.codigo === undefined) throw new ErroValidacao('falta a coluna "codigo" no cabeçalho. Use o modelo do painel.');
  if (posicao.preco === undefined) throw new ErroValidacao('falta a coluna "preco_venda" no cabeçalho. Use o modelo do painel.');
  return posicao;
}

/** "Preço de venda" → "preco_de_venda" */
export function normalizarCabecalho(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

const ehZip = (bytes: Buffer) => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50;

/** CSV salvo pelo Excel costuma vir em Windows-1252: tenta UTF-8 estrito e cai para ele. */
export function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

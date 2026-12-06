// ZIP mínimo (o .xlsx é um ZIP de XMLs). Só o necessário: ler entradas "stored"/"deflate" e escrever com deflate.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { ErroValidacao } from '../dominio/erros.ts';

const ASSINATURA_FIM = 0x06054b50;
const ASSINATURA_CENTRAL = 0x02014b50;
const ASSINATURA_LOCAL = 0x04034b50;
const MAXIMO_ENTRADAS = 500;
/**
 * Teto do conteúdo descompactado: barra "bombas de zip" e mantém a leitura abaixo de ~0,5 s.
 * A planilha padrão com 2 mil produtos fica bem abaixo de 1 MB.
 */
const MAXIMO_DESCOMPACTADO = 5 * 1024 * 1024;

export interface ArquivoZip {
  readonly nome: string;
  readonly dados: Buffer;
}

const invalido = () => new ErroValidacao('o arquivo .xlsx está corrompido ou não é do Excel');

/** Lê todas as entradas de um ZIP. Erros de formato viram ErroValidacao. */
export function lerZip(zip: Buffer): Map<string, Buffer> {
  const fim = acharFimDoDiretorio(zip);
  const total = zip.readUInt16LE(fim + 10);
  let posicao = zip.readUInt32LE(fim + 16);
  if (total > MAXIMO_ENTRADAS) throw invalido();

  const arquivos = new Map<string, Buffer>();
  let somaDescompactada = 0;
  for (let i = 0; i < total; i++) {
    if (posicao + 46 > zip.length || zip.readUInt32LE(posicao) !== ASSINATURA_CENTRAL) throw invalido();
    const metodo = zip.readUInt16LE(posicao + 10);
    const compactado = zip.readUInt32LE(posicao + 20);
    const tamanho = zip.readUInt32LE(posicao + 24);
    const nomeTam = zip.readUInt16LE(posicao + 28);
    const extraTam = zip.readUInt16LE(posicao + 30);
    const comentarioTam = zip.readUInt16LE(posicao + 32);
    const local = zip.readUInt32LE(posicao + 42);
    const nome = zip.toString('utf8', posicao + 46, posicao + 46 + nomeTam);
    posicao += 46 + nomeTam + extraTam + comentarioTam;

    somaDescompactada += tamanho;
    if (somaDescompactada > MAXIMO_DESCOMPACTADO) throw new ErroValidacao('o arquivo .xlsx é grande demais');
    if (nome.endsWith('/')) continue;
    arquivos.set(nome, extrair(zip, local, metodo, compactado, tamanho));
  }
  return arquivos;
}

function acharFimDoDiretorio(zip: Buffer): number {
  if (zip.length < 22) throw invalido();
  const inicio = Math.max(0, zip.length - 22 - 0xffff);
  for (let i = zip.length - 22; i >= inicio; i--) {
    if (zip.readUInt32LE(i) === ASSINATURA_FIM) return i;
  }
  throw invalido();
}

function extrair(zip: Buffer, local: number, metodo: number, compactado: number, tamanho: number): Buffer {
  if (local + 30 > zip.length || zip.readUInt32LE(local) !== ASSINATURA_LOCAL) throw invalido();
  const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const bruto = zip.subarray(inicio, inicio + compactado);
  if (bruto.length !== compactado) throw invalido();
  try {
    if (metodo === 0) return Buffer.from(bruto);
    if (metodo === 8) return inflateRawSync(bruto, { maxOutputLength: Math.max(tamanho, 1) });
  } catch {
    throw invalido();
  }
  throw invalido();
}

/** Monta um ZIP (deflate) com as entradas na ordem dada. */
export function escreverZip(arquivos: readonly ArquivoZip[]): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;

  for (const { nome, dados } of arquivos) {
    const nomeBytes = Buffer.from(nome, 'utf8');
    const compactado = deflateRawSync(dados);
    const crc = crc32(dados);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(ASSINATURA_LOCAL, 0);
    local.writeUInt16LE(20, 4); // versão
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0x00210000, 10); // 01/01/1980 00:00 (data fixa: arquivo reproduzível)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compactado.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBytes.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(ASSINATURA_CENTRAL, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0x00210000, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compactado.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBytes.length, 28);
    central.writeUInt32LE(deslocamento, 42);

    locais.push(local, nomeBytes, compactado);
    centrais.push(central, nomeBytes);
    deslocamento += local.length + nomeBytes.length + compactado.length;
  }

  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(ASSINATURA_FIM, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

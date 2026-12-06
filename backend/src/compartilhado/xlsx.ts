// Excel (.xlsx) sem dependências: lê a primeira aba como tabela de textos e escreve pastas simples
// com estilos fixos, colunas travadas e validação de dados.
import { ErroValidacao } from '../dominio/erros.ts';
import { escreverZip, lerZip } from './zip.ts';

// ---------------------------------------------------------------- leitura

/** Primeira aba do arquivo como linhas de texto. Datas viram "dd/mm/aaaa"; números, texto com ponto decimal. */
export function lerXlsx(arquivo: Buffer): string[][] {
  const partes = lerZip(arquivo);
  const texto = (nome: string) => partes.get(nome)?.toString('utf8') ?? null;

  const workbook = texto('xl/workbook.xml');
  if (!workbook) throw new ErroValidacao('o arquivo não é uma planilha do Excel (.xlsx)');
  const caminhoAba = caminhoDaPrimeiraAba(workbook, texto('xl/_rels/workbook.xml.rels') ?? '');
  const aba = texto(caminhoAba);
  if (!aba) throw new ErroValidacao('a planilha não tem nenhuma aba');

  const compartilhados = lerTextosCompartilhados(texto('xl/sharedStrings.xml'));
  const estilosDeData = lerEstilosDeData(texto('xl/styles.xml'));
  const data1904 = atributo(elementos(workbook, 'workbookPr')[0]?.atributos ?? '', 'date1904');
  return lerLinhas(aba, { compartilhados, estilosDeData, base1904: data1904 === '1' || data1904 === 'true' });
}

/** Limites da leitura: a planilha de preços tem poucas colunas e no máximo alguns milhares de linhas. */
const MAXIMO_LINHA = 10_000;
const MAXIMO_COLUNA = 100;

interface Elemento {
  readonly atributos: string;
  readonly corpo: string;
  readonly inicio: number;
  readonly fim: number;
}

/**
 * Elementos `<tag ...>corpo</tag>` ou `<tag .../>`, em ordem, sem aninhamento da mesma tag.
 * Varredura linear com indexOf: XML malformado ou gigante não trava o servidor (sem regex que volta atrás).
 */
function elementos(xml: string, tag: string): Elemento[] {
  const abre = `<${tag}`;
  const fecha = `</${tag}>`;
  const encontrados: Elemento[] = [];
  let inicio = xml.indexOf(abre);
  while (inicio !== -1) {
    const seguinte = xml.charCodeAt(inicio + abre.length);
    const ehATag = seguinte === 62 /* > */ || seguinte === 47 /* / */ || seguinte === 32 || seguinte === 9 || seguinte === 10 || seguinte === 13;
    if (!ehATag) {
      inicio = xml.indexOf(abre, inicio + abre.length);
      continue;
    }
    const fimDaAbertura = xml.indexOf('>', inicio);
    if (fimDaAbertura === -1) break;
    if (xml.charCodeAt(fimDaAbertura - 1) === 47 /* / */) {
      const atributos = xml.slice(inicio + abre.length, fimDaAbertura - 1);
      encontrados.push({ atributos, corpo: '', inicio, fim: fimDaAbertura + 1 });
      inicio = xml.indexOf(abre, fimDaAbertura + 1);
      continue;
    }
    const fechamento = xml.indexOf(fecha, fimDaAbertura + 1);
    if (fechamento === -1) break;
    const fim = fechamento + fecha.length;
    encontrados.push({ atributos: xml.slice(inicio + abre.length, fimDaAbertura), corpo: xml.slice(fimDaAbertura + 1, fechamento), inicio, fim });
    inicio = xml.indexOf(abre, fim);
  }
  return encontrados;
}

/** Valor de um atributo (nome="valor") já decodificado, ou null. */
function atributo(atributos: string, nome: string): string | null {
  const marcador = `${nome}="`;
  let posicao = atributos.indexOf(marcador);
  // o nome precisa começar no limite de uma palavra: "r" não pode casar com "attr"
  while (posicao > 0 && !/\s/.test(atributos[posicao - 1]!)) posicao = atributos.indexOf(marcador, posicao + 1);
  if (posicao === -1) return null;
  const valor = posicao + marcador.length;
  const aspas = atributos.indexOf('"', valor);
  return aspas === -1 ? null : decodificarEntidades(atributos.slice(valor, aspas));
}

/** O XML sem os elementos de uma tag (ex.: a fonética <rPh> dentro dos textos). */
function semElementos(xml: string, tag: string): string {
  let resultado = '';
  let ultimo = 0;
  for (const { inicio, fim } of elementos(xml, tag)) {
    resultado += xml.slice(ultimo, inicio);
    ultimo = fim;
  }
  return resultado + xml.slice(ultimo);
}

function caminhoDaPrimeiraAba(workbook: string, relacoes: string): string {
  const id = atributo(elementos(workbook, 'sheet')[0]?.atributos ?? '', 'r:id');
  const alvo = id ? elementos(relacoes, 'Relationship').find((r) => atributo(r.atributos, 'Id') === id) : undefined;
  const destino = alvo ? atributo(alvo.atributos, 'Target') : null;
  if (!destino) return 'xl/worksheets/sheet1.xml';
  return destino.startsWith('/') ? destino.slice(1) : `xl/${destino.replace(/^\.\//, '')}`;
}

function lerTextosCompartilhados(xml: string | null): string[] {
  if (!xml) return [];
  return elementos(xml, 'si').map(({ corpo }) => textoDosNos(semElementos(corpo, 'rPh')));
}

const FORMATOS_DE_DATA_EMBUTIDOS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Índices de estilo (atributo s da célula) cujo formato é data. */
function lerEstilosDeData(xml: string | null): Set<number> {
  const datas = new Set<number>();
  if (!xml) return datas;
  const personalizados = new Map<number, string>();
  for (const { atributos } of elementos(xml, 'numFmt')) {
    const id = atributo(atributos, 'numFmtId');
    const codigo = atributo(atributos, 'formatCode');
    if (id !== null && codigo !== null) personalizados.set(Number(id), codigo);
  }
  const cellXfs = elementos(xml, 'cellXfs')[0]?.corpo ?? '';
  elementos(cellXfs, 'xf').forEach(({ atributos }, indice) => {
    const formato = Number(atributo(atributos, 'numFmtId') ?? 0);
    if (FORMATOS_DE_DATA_EMBUTIDOS.has(formato) || ehCodigoDeData(personalizados.get(formato))) datas.add(indice);
  });
  return datas;
}

function ehCodigoDeData(codigo: string | undefined): boolean {
  if (!codigo) return false;
  const semLiterais = codigo.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dy]/i.test(semLiterais) || /m{3,}/i.test(semLiterais);
}

interface ContextoLeitura {
  readonly compartilhados: readonly string[];
  readonly estilosDeData: ReadonlySet<number>;
  readonly base1904: boolean;
}

function lerLinhas(aba: string, ctx: ContextoLeitura): string[][] {
  const linhas: string[][] = [];
  let proxima = 1;
  for (const { atributos, corpo: conteudo } of elementos(aba, 'row')) {
    const numero = Number(atributo(atributos, 'r') ?? proxima);
    if (!Number.isInteger(numero) || numero < 1 || numero > MAXIMO_LINHA) {
      throw new ErroValidacao(`a planilha passa de ${MAXIMO_LINHA} linhas`);
    }
    proxima = numero + 1;
    const linha: string[] = [];
    let proximaColuna = 0;
    for (const { atributos: attrCelula, corpo } of elementos(conteudo, 'c')) {
      const ref = /^([A-Z]{1,3})\d+$/.exec(atributo(attrCelula, 'r') ?? '')?.[1];
      const coluna = ref ? indiceDaColuna(ref) : proximaColuna;
      if (coluna >= MAXIMO_COLUNA) throw new ErroValidacao(`a planilha passa de ${MAXIMO_COLUNA} colunas`);
      proximaColuna = coluna + 1;
      linha[coluna] = valorDaCelula(attrCelula, corpo, ctx);
    }
    linhas[numero - 1] = Array.from(linha, (v) => v ?? '');
  }
  return Array.from(linhas, (l) => l ?? []);
}

function valorDaCelula(atributos: string, corpo: string, ctx: ContextoLeitura): string {
  const tipo = atributo(atributos, 't') ?? 'n';
  const v = elementos(corpo, 'v')[0]?.corpo;
  switch (tipo) {
    case 's': return ctx.compartilhados[Number(v)] ?? '';
    case 'inlineStr': return textoDosNos(elementos(corpo, 'is')[0]?.corpo ?? '');
    case 'str': return decodificarEntidades(v ?? '');
    case 'b': return v === '1' ? 'VERDADEIRO' : 'FALSO';
    case 'e': return '';
    default: {
      if (v === undefined || v === '') return '';
      const numero = Number(v);
      if (!Number.isFinite(numero)) return decodificarEntidades(v);
      const estilo = Number(atributo(atributos, 's') ?? -1);
      return ctx.estilosDeData.has(estilo) ? serialParaData(numero, ctx.base1904) : String(numero);
    }
  }
}

/** Número de série do Excel → "dd/mm/aaaa". */
export function serialParaData(serial: number, base1904 = false): string {
  const base = base1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const data = new Date(base + Math.floor(serial) * 86_400_000);
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${dois(data.getUTCDate())}/${dois(data.getUTCMonth() + 1)}/${data.getUTCFullYear()}`;
}

/** "AAAA-MM-DD" → número de série do Excel. */
export function dataParaSerial(iso: string): number {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return Math.round((Date.UTC(ano!, mes! - 1, dia!) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function textoDosNos(xml: string): string {
  return elementos(xml, 't').map(({ corpo }) => decodificarEntidades(corpo)).join('');
}

function indiceDaColuna(letras: string): number {
  return [...letras].reduce((n, l) => n * 26 + (l.charCodeAt(0) - 64), 0) - 1;
}

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#x([0-9A-Fa-f]{1,6});/g, (_, h: string) => caractere(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d: string) => caractere(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Código numérico de caractere; fora do Unicode vira "�" em vez de derrubar a leitura. */
const caractere = (codigo: number) => (codigo <= 0x10ffff ? String.fromCodePoint(codigo) : '�');

// ---------------------------------------------------------------- escrita

/** Estilos disponíveis na escrita (a ordem casa com ESTILOS_XML). */
export type Estilo = 'normal' | 'cabecalho' | 'travado' | 'preco' | 'data' | 'titulo' | 'paragrafo';
const INDICE_ESTILO: Record<Estilo, number> = { normal: 0, cabecalho: 1, travado: 2, preco: 3, data: 4, titulo: 5, paragrafo: 6 };

export type Celula =
  | { readonly texto: string; readonly estilo?: Estilo }
  | { readonly numero: number; readonly estilo?: Estilo }
  | { readonly data: string; readonly estilo?: Estilo }
  | { readonly vazio: true; readonly estilo?: Estilo };

export interface Validacao {
  readonly tipo: 'decimal' | 'date';
  readonly intervalo: string;
  readonly minimo: number;
  readonly maximo?: number;
  readonly tituloAjuda: string;
  readonly ajuda: string;
  readonly tituloErro: string;
  readonly erro: string;
}

export interface Aba {
  readonly nome: string;
  readonly larguras: readonly number[];
  readonly linhas: readonly (readonly Celula[])[];
  readonly congelarCabecalho?: boolean;
  /** Protege a aba: só as células de estilo "preco" e "data" ficam editáveis. */
  readonly protegida?: boolean;
  readonly validacoes?: readonly Validacao[];
}

export function escreverXlsx(abas: readonly Aba[]): Buffer {
  const arquivo = (nome: string, xml: string) => ({ nome, dados: Buffer.from(xml, 'utf8') });
  return escreverZip([
    arquivo('[Content_Types].xml', tiposDeConteudo(abas.length)),
    arquivo('_rels/.rels', RELS_RAIZ),
    arquivo('xl/workbook.xml', livro(abas)),
    arquivo('xl/_rels/workbook.xml.rels', relacoesDoLivro(abas.length)),
    arquivo('xl/styles.xml', ESTILOS_XML),
    ...abas.map((aba, i) => arquivo(`xl/worksheets/sheet${i + 1}.xml`, planilhaXml(aba))),
  ]);
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_PRINCIPAL = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const RELS_RAIZ = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

function tiposDeConteudo(totalAbas: number): string {
  const abas = Array.from({ length: totalAbas }, (_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  return `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    `${abas}</Types>`;
}

function livro(abas: readonly Aba[]): string {
  const folhas = abas.map((a, i) => `<sheet name="${escaparXml(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  return `${XML}<workbook xmlns="${NS_PRINCIPAL}" xmlns:r="${NS_REL}"><bookViews><workbookView activeTab="0"/></bookViews>` +
    `<sheets>${folhas}</sheets></workbook>`;
}

function relacoesDoLivro(totalAbas: number): string {
  const abas = Array.from({ length: totalAbas }, (_, i) =>
    `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('');
  return `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas}` +
    `<Relationship Id="rId${totalAbas + 1}" Type="${NS_REL}/styles" Target="styles.xml"/></Relationships>`;
}

function planilhaXml(aba: Aba): string {
  const visao = aba.congelarCabecalho
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const colunas = aba.larguras.length
    ? `<cols>${aba.larguras.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join('')}</cols>`
    : '';
  const linhas = aba.linhas.map((linha, i) =>
    `<row r="${i + 1}">${linha.map((c, j) => celulaXml(c, `${letraDaColuna(j)}${i + 1}`)).join('')}</row>`).join('');
  const protecao = aba.protegida ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : '';
  const validacoes = aba.validacoes?.length
    ? `<dataValidations count="${aba.validacoes.length}">${aba.validacoes.map(validacaoXml).join('')}</dataValidations>`
    : '';
  return `${XML}<worksheet xmlns="${NS_PRINCIPAL}" xmlns:r="${NS_REL}">${visao}<sheetFormatPr defaultRowHeight="18"/>` +
    `${colunas}<sheetData>${linhas}</sheetData>${protecao}${validacoes}` +
    '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
}

function celulaXml(c: Celula, ref: string): string {
  const s = INDICE_ESTILO[c.estilo ?? 'normal'];
  const estilo = s ? ` s="${s}"` : '';
  if ('texto' in c) return `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${escaparXml(c.texto)}</t></is></c>`;
  if ('numero' in c) return `<c r="${ref}"${estilo}><v>${c.numero}</v></c>`;
  if ('data' in c) return `<c r="${ref}"${estilo}><v>${dataParaSerial(c.data)}</v></c>`;
  return `<c r="${ref}"${estilo}/>`;
}

function validacaoXml(v: Validacao): string {
  const operador = v.maximo === undefined ? 'greaterThanOrEqual' : 'between';
  return `<dataValidation type="${v.tipo}" operator="${operador}" allowBlank="1" showInputMessage="1" showErrorMessage="1" ` +
    `errorStyle="stop" errorTitle="${escaparXml(v.tituloErro)}" error="${escaparXml(v.erro)}" ` +
    `promptTitle="${escaparXml(v.tituloAjuda)}" prompt="${escaparXml(v.ajuda)}" sqref="${v.intervalo}">` +
    `<formula1>${v.minimo}</formula1>${v.maximo === undefined ? '' : `<formula2>${v.maximo}</formula2>`}</dataValidation>`;
}

export function letraDaColuna(indice: number): string {
  let n = indice + 1;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
}

function escaparXml(texto: string): string {
  return texto
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Índices de cellXfs: 0 normal, 1 cabeçalho, 2 travado, 3 preço (editável), 4 data (editável), 5 título, 6 parágrafo.
const ESTILOS_XML = `${XML}<styleSheet xmlns="${NS_PRINCIPAL}">` +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>' +
  '<fonts count="4">' +
  '<font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFF6E7D3"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="14"/><color rgb="FF49231A"/><name val="Calibri"/></font>' +
  '<font><sz val="11"/><color rgb="FF5C4A42"/><name val="Calibri"/></font>' +
  '</fonts>' +
  '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF49231A"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF1EAE2"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF8E1"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left style="thin"><color rgb="FFD9CBB8"/></left><right style="thin"><color rgb="FFD9CBB8"/></right>' +
  '<top style="thin"><color rgb="FFD9CBB8"/></top><bottom style="thin"><color rgb="FFD9CBB8"/></bottom><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="7">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>' +
  '<xf numFmtId="165" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

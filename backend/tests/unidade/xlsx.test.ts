import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { CABECALHO_MODELO, gerarModeloPlanilha } from '../../src/aplicacao/modelo-planilha.ts';
import { lerPlanilhaDePrecos } from '../../src/aplicacao/planilha-precos.ts';
import { dataParaSerial, escreverXlsx, letraDaColuna, lerXlsx, serialParaData } from '../../src/compartilhado/xlsx.ts';
import { escreverZip, lerZip } from '../../src/compartilhado/zip.ts';
import { ErroValidacao } from '../../src/dominio/erros.ts';

describe('zip', () => {
  it('ida e volta preserva nomes e conteúdo (inclusive acentos)', () => {
    const zip = escreverZip([
      { nome: 'a.txt', dados: Buffer.from('olá') },
      { nome: 'pasta/ç.xml', dados: Buffer.alloc(50_000, 'x') },
    ]);
    const lidos = lerZip(zip);
    assert.equal(lidos.get('a.txt')?.toString(), 'olá');
    assert.equal(lidos.get('pasta/ç.xml')?.length, 50_000);
  });

  it('recusa arquivo que não é zip ou está truncado', () => {
    assert.throws(() => lerZip(Buffer.from('não sou zip, só texto qualquer')), ErroValidacao);
    const zip = escreverZip([{ nome: 'a.txt', dados: Buffer.from('conteúdo') }]);
    assert.throws(() => lerZip(zip.subarray(0, zip.length - 30)), ErroValidacao);
  });

  it('barra bomba de zip (conteúdo declarado gigante)', () => {
    const zip = escreverZip([{ nome: 'a.txt', dados: Buffer.from('x') }]);
    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    zip.writeUInt32LE(500 * 1024 * 1024, central + 24);
    assert.throws(() => lerZip(zip), /grande demais/);
  });

  it('não confia no tamanho declarado ao descompactar', () => {
    const dados = Buffer.alloc(10_000, 'a');
    const zip = escreverZip([{ nome: 'a.txt', dados }]);
    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    zip.writeUInt32LE(10, central + 24); // declara 10 bytes, mas descompacta 10 000
    assert.ok(deflateRawSync(dados).length > 0);
    assert.throws(() => lerZip(zip), ErroValidacao);
  });
});

describe('datas do Excel', () => {
  it('converte série ↔ data', () => {
    assert.equal(dataParaSerial('2026-12-31'), 46387);
    assert.equal(serialParaData(46387), '31/12/2026');
    assert.equal(serialParaData(46387.75), '31/12/2026');
    assert.equal(serialParaData(0, true), '01/01/1904');
  });
  it('letras de coluna', () => {
    assert.deepEqual([0, 25, 26, 27, 701, 702].map(letraDaColuna), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
});

describe('xlsx: escrita e leitura', () => {
  it('ida e volta com texto, número, data, vazio e caracteres especiais', () => {
    const arquivo = escreverXlsx([{
      nome: 'Preços',
      larguras: [10, 10, 10, 10],
      linhas: [
        [{ texto: 'codigo' }, { texto: 'preco_venda' }, { texto: 'valido_ate' }, { texto: 'obs' }],
        [{ texto: 'a&b <c> "d"' }, { numero: 89.9, estilo: 'preco' }, { data: '2026-12-31', estilo: 'data' }, { vazio: true }],
      ],
    }]);
    assert.deepEqual(lerXlsx(arquivo), [
      ['codigo', 'preco_venda', 'valido_ate', 'obs'],
      ['a&b <c> "d"', '89.9', '31/12/2026', ''],
    ]);
  });

  it('lê textos compartilhados, células puladas e a primeira aba pela ordem do livro', () => {
    const xml = (s: string) => Buffer.from(s);
    const arquivo = escreverZip([
      { nome: 'xl/workbook.xml', dados: xml('<workbook xmlns:r="r"><sheets><sheet name="Primeira" sheetId="2" r:id="rId7"/><sheet name="Outra" sheetId="1" r:id="rId1"/></sheets></workbook>') },
      { nome: 'xl/_rels/workbook.xml.rels', dados: xml('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId7" Target="/xl/worksheets/sheet2.xml"/></Relationships>') },
      { nome: 'xl/sharedStrings.xml', dados: xml('<sst><si><t>codigo</t></si><si><r><t>pre</t></r><r><t xml:space="preserve">co</t></r></si><si><t>Ação &amp; cia</t></si></sst>') },
      { nome: 'xl/worksheets/sheet1.xml', dados: xml('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>errada</t></is></c></row></sheetData></worksheet>') },
      { nome: 'xl/worksheets/sheet2.xml', dados: xml('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="C3"><v>1299.9000000000001</v></c></row></sheetData></worksheet>') },
    ]);
    assert.deepEqual(lerXlsx(arquivo), [['codigo', '', 'preco'], [], ['Ação & cia', '', '1299.9']]);
  });

  it('reconhece data por formato personalizado e por formato embutido', () => {
    const arquivo = escreverZip([
      { nome: 'xl/workbook.xml', dados: Buffer.from('<workbook><sheets><sheet r:id="rId1"/></sheets></workbook>') },
      { nome: 'xl/_rels/workbook.xml.rels', dados: Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>') },
      { nome: 'xl/styles.xml', dados: Buffer.from('<styleSheet><numFmts><numFmt numFmtId="170" formatCode="d/m/yyyy;@"/><numFmt numFmtId="171" formatCode="&quot;R$&quot; #,##0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="14"/><xf numFmtId="171"/></cellXfs></styleSheet>') },
      { nome: 'xl/worksheets/sheet1.xml', dados: Buffer.from('<worksheet><sheetData><row r="1"><c r="A1" s="1"><v>46387</v></c><c r="B1" s="2"><v>46388</v></c><c r="C1" s="3"><v>46387</v></c></row></sheetData></worksheet>') },
    ]);
    assert.deepEqual(lerXlsx(arquivo), [['31/12/2026', '01/01/2027', '46387']]);
  });

  it('arquivo .xlsx sem livro é recusado com mensagem clara', () => {
    assert.throws(() => lerXlsx(escreverZip([{ nome: 'x.txt', dados: Buffer.from('x') }])), /não é uma planilha do Excel/);
  });
});

describe('xlsx: arquivos hostis não travam nem derrubam o servidor', () => {
  const comAba = (aba: string, extras: Array<{ nome: string; dados: Buffer }> = []) => escreverZip([
    { nome: 'xl/workbook.xml', dados: Buffer.from('<workbook><sheets><sheet r:id="rId1"/></sheets></workbook>') },
    { nome: 'xl/_rels/workbook.xml.rels', dados: Buffer.from('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>') },
    { nome: 'xl/worksheets/sheet1.xml', dados: Buffer.from(aba) },
    ...extras,
  ]);
  const rapido = (fn: () => unknown) => {
    const inicio = performance.now();
    try { fn(); } catch { /* recusar também vale; o que importa é o tempo */ }
    const ms = performance.now() - inicio;
    assert.ok(ms < 1000, `levou ${Math.round(ms)} ms`);
  };

  it('tags sem fechamento (regex com retrocesso levaria minutos)', () => {
    rapido(() => lerXlsx(comAba('<row>'.repeat(400_000))));
    rapido(() => lerXlsx(comAba(`<row r="1">${'<c r="A1">'.repeat(400_000)}</row>`)));
    rapido(() => lerXlsx(comAba('<row r="1"></row>', [{ nome: 'xl/sharedStrings.xml', dados: Buffer.from('<si><t>'.repeat(300_000)) }])));
    rapido(() => lerXlsx(comAba('<row r="1"></row>', [{ nome: 'xl/styles.xml', dados: Buffer.from('<numFmt numFmtId="1" '.repeat(200_000)) }])));
  });

  it('número de linha ou coluna gigante é recusado (sem alocar milhões de células)', () => {
    assert.throws(() => lerXlsx(comAba('<sheetData><row r="5000000"><c r="A5000000"><v>1</v></c></row></sheetData>')), /linhas/);
    assert.throws(() => lerXlsx(comAba('<sheetData><row r="1"><c r="ZZZ1"><v>1</v></c></row></sheetData>')), /colunas/);
    assert.throws(() => lerXlsx(comAba('<sheetData><row r="0"></row></sheetData>')), ErroValidacao);
  });

  it('referência de caractere fora do Unicode não derruba a leitura', () => {
    const arquivo = comAba('<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a&#x110000;b&#99999999;</t></is></c></row></sheetData>');
    assert.deepEqual(lerXlsx(arquivo), [['a�b&#99999999;']]);
  });
});

describe('modelo padrão de importação', () => {
  const produtos = [
    { codigo: 'panetone', nome: 'Panetone Trufado', peso: '750 g', precoCentavos: 8990, validoAte: null },
    { codigo: 'trufa', nome: 'Trufa ao Leite', peso: '30 g', precoCentavos: null, validoAte: null },
    { codigo: 'vencido', nome: 'Produto Vencido', peso: '', precoCentavos: 5000, validoAte: '2026-12-01' },
    { codigo: 'com-validade', nome: 'Com Validade', peso: '', precoCentavos: 4500, validoAte: '2026-12-31' },
  ];
  const arquivo = gerarModeloPlanilha(produtos, '2026-12-05');
  const partes = lerZip(arquivo);
  const aba = partes.get('xl/worksheets/sheet1.xml')!.toString();

  it('primeira aba é a de preços, com o cabeçalho que o importador entende', () => {
    const [cabecalho, ...linhas] = lerXlsx(arquivo);
    assert.deepEqual(cabecalho, [...CABECALHO_MODELO]);
    assert.deepEqual(linhas, [
      ['panetone', 'Panetone Trufado', '750 g', '89.9', ''],
      ['trufa', 'Trufa ao Leite', '30 g', '', ''],
      ['vencido', 'Produto Vencido', '', '', ''],
      ['com-validade', 'Com Validade', '', '45', '31/12/2026'],
    ]);
  });

  it('o modelo baixado volta pelo importador sem erro (ida e volta)', () => {
    const linhas = lerPlanilhaDePrecos(arquivo);
    assert.deepEqual(linhas.map((l) => [l.codigo, l.preco, l.validade]), [
      ['panetone', '89.9', ''], ['trufa', '', ''], ['vencido', '', ''], ['com-validade', '45', '31/12/2026'],
    ]);
  });

  it('aba protegida, só preço e validade editáveis, com validação e cabeçalho congelado', () => {
    assert.match(aba, /<sheetProtection sheet="1"/);
    assert.match(aba, /<dataValidation type="decimal" operator="between"[^>]*sqref="D2:D5"><formula1>0.01<\/formula1><formula2>10000<\/formula2>/);
    assert.match(aba, /<dataValidation type="date" operator="greaterThanOrEqual"[^>]*sqref="E2:E5"><formula1>46361<\/formula1>/);
    assert.match(aba, /state="frozen"/);
    const estilos = partes.get('xl/styles.xml')!.toString();
    assert.equal((estilos.match(/<protection locked="0"\/>/g) ?? []).length, 2, 'só os estilos de preço e data ficam destravados');
  });

  it('traz a aba de instruções', () => {
    assert.match(partes.get('xl/workbook.xml')!.toString(), /name="Como preencher"/);
    assert.match(partes.get('xl/worksheets/sheet2.xml')!.toString(), /código/);
  });
});

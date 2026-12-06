// Planilha padrão de importação (.xlsx): códigos e nomes travados, só preço e validade editáveis.
import { dataParaSerial, escreverXlsx, type Aba, type Celula } from '../compartilhado/xlsx.ts';
import { PRECO_MAXIMO_CENTAVOS } from '../dominio/dinheiro.ts';
import type { DataIso } from '../dominio/validade.ts';

export interface ProdutoNoModelo {
  readonly codigo: string;
  readonly nome: string;
  readonly peso: string;
  /** Preço gravado hoje, para quem quiser mudar só alguns. */
  readonly precoCentavos: number | null;
  readonly validoAte: DataIso | null;
}

export const CABECALHO_MODELO = ['codigo', 'produto', 'peso', 'preco_venda', 'valido_ate'] as const;
export const NOME_ABA_PRECOS = 'Preços';

const INSTRUCOES: readonly string[] = [
  'Preencha só as colunas amarelas: preco_venda e valido_ate. Código, produto e peso vêm do catálogo e ficam travados.',
  'O código identifica o produto. É por ele que o painel sabe qual preço trocar.',
  'Preço em reais, só o número: 89,90. Sem "R$" escrito à mão (o Excel já mostra).',
  'Deixe o preço em branco para manter o preço atual daquele produto.',
  'valido_ate é opcional: depois desse dia o site volta a mostrar "consulte". Em branco = vale até a próxima importação.',
  'Se o preço baixar, o site mostra o preço antigo riscado e o novo em destaque. Se subir, só troca o valor.',
  'No painel administrativo: Importar > Escolher planilha. Confira a prévia antes de confirmar. Nada é gravado sem confirmar.',
  'Se uma linha tiver erro, nada é importado. O painel mostra qual linha corrigir.',
  'Produto novo? Ele precisa entrar no catálogo do site antes; depois baixe o modelo de novo.',
];

export function gerarModeloPlanilha(produtos: readonly ProdutoNoModelo[], hoje: DataIso): Buffer {
  return escreverXlsx([abaDePrecos(produtos, hoje), abaDeInstrucoes()]);
}

function abaDePrecos(produtos: readonly ProdutoNoModelo[], hoje: DataIso): Aba {
  const ultima = Math.max(produtos.length + 1, 2);
  const cabecalho: Celula[] = CABECALHO_MODELO.map((texto) => ({ texto, estilo: 'cabecalho' }));
  const linhas: Celula[][] = produtos.map((p) => {
    // preço vencido vai em branco: reenviar o modelo sem mexer não pode reativá-lo
    const vigente = p.precoCentavos !== null && (p.validoAte === null || p.validoAte >= hoje);
    return [
      { texto: p.codigo, estilo: 'travado' },
      { texto: p.nome, estilo: 'travado' },
      { texto: p.peso, estilo: 'travado' },
      vigente ? { numero: p.precoCentavos! / 100, estilo: 'preco' } : { vazio: true, estilo: 'preco' },
      vigente && p.validoAte ? { data: p.validoAte, estilo: 'data' } : { vazio: true, estilo: 'data' },
    ];
  });

  return {
    nome: NOME_ABA_PRECOS,
    larguras: [44, 52, 12, 16, 14],
    linhas: [cabecalho, ...linhas],
    congelarCabecalho: true,
    protegida: true,
    validacoes: [
      {
        tipo: 'decimal',
        intervalo: `D2:D${ultima}`,
        minimo: 0.01,
        maximo: PRECO_MAXIMO_CENTAVOS / 100,
        tituloAjuda: 'Preço de venda',
        ajuda: 'Em reais, ex.: 89,90. Em branco mantém o preço atual.',
        tituloErro: 'Preço inválido',
        erro: `Digite só o valor em reais, entre 0,01 e ${PRECO_MAXIMO_CENTAVOS / 100}.`,
      },
      {
        tipo: 'date',
        intervalo: `E2:E${ultima}`,
        minimo: dataParaSerial(hoje),
        tituloAjuda: 'Válido até (opcional)',
        ajuda: 'Último dia do preço, ex.: 31/12/2026. Em branco vale até a próxima importação.',
        tituloErro: 'Data inválida',
        erro: 'Use uma data a partir de hoje, no formato dd/mm/aaaa.',
      },
    ],
  };
}

function abaDeInstrucoes(): Aba {
  return {
    nome: 'Como preencher',
    larguras: [110],
    linhas: [
      [{ texto: 'Como preencher a planilha de preços', estilo: 'titulo' }],
      [{ vazio: true }],
      ...INSTRUCOES.map((t, i): Celula[] => [{ texto: `${i + 1}. ${t}`, estilo: 'paragrafo' }]),
    ],
  };
}


import { lerPrecoEmCentavos } from '../dominio/dinheiro.ts';
import { ErroValidacao } from '../dominio/erros.ts';
import { atualizarPreco, descontoPercentual, type Variacao } from '../dominio/regra-preco.ts';
import { estaVigente, lerValidade, type DataIso } from '../dominio/validade.ts';
import { normalizarCabecalho, type LinhaPlanilha } from './planilha-precos.ts';
import type { Catalogo, NovoPrecoProduto, PrecoGravado, ProdutoCatalogo, ResumoImportacao } from './portas.ts';

export interface LinhaAnalisada {
  readonly numero: number;
  /** Código do produto (chave da importação). */
  readonly sku: string;
  readonly nome: string;
  readonly precoAtualCentavos: number | null;
  readonly precoNovoCentavos: number | null;
  /** Preço que vai aparecer riscado no site depois de importar. */
  readonly precoRiscadoCentavos: number | null;
  readonly descontoPct: number;
  readonly variacao: Variacao | null;
  readonly validoAte: DataIso | null;
  /** Preço em branco: a linha fica de fora e o preço atual continua. */
  readonly ignorada: boolean;
  readonly erros: readonly string[];
}

export interface AnaliseImportacao {
  readonly valida: boolean;
  readonly resumo: ResumoImportacao;
  readonly linhas: readonly LinhaAnalisada[];
  /** Linhas prontas para gravar. Vazio quando a planilha tem qualquer erro. */
  readonly aGravar: readonly NovoPrecoProduto[];
}

export interface ContextoAnalise {
  readonly catalogo: Catalogo;
  readonly hoje: DataIso;
  /** Preço gravado de cada código da planilha (os que ainda não têm preço ficam de fora). */
  readonly atuais: ReadonlyMap<string, PrecoGravado>;
}

/**
 * Confere a planilha linha a linha, pelo código do produto, e calcula o que muda, sem gravar nada.
 * A importação é tudo ou nada: basta uma linha com erro para a planilha inteira ser recusada.
 * Linha com preço em branco é ignorada (mantém o preço atual), para o modelo poder ir inteiro.
 */
export function analisarImportacao(planilha: readonly LinhaPlanilha[], contexto: ContextoAnalise): AnaliseImportacao {
  const repetidos = codigosRepetidos(planilha);
  const resultados = planilha.map((linha) => analisarLinha(linha, contexto, repetidos));
  const linhas = resultados.map((r) => r.analisada);
  const resumo = resumir(linhas);
  const valida = resumo.comErro === 0;
  const aGravar = valida ? resultados.flatMap((r) => (r.aGravar ? [r.aGravar] : [])) : [];
  return { valida, resumo, linhas, aGravar };
}

interface ResultadoLinha {
  readonly analisada: LinhaAnalisada;
  readonly aGravar: NovoPrecoProduto | null;
}

function analisarLinha(linha: LinhaPlanilha, contexto: ContextoAnalise, repetidos: ReadonlySet<string>): ResultadoLinha {
  const { codigo } = linha;
  const doCatalogo = codigo ? contexto.catalogo.buscar(codigo) : null;
  const gravado = contexto.atuais.get(codigo) ?? null;
  // preço vencido já não aparece no site: o novo entra como 'novo', sem riscar um valor que ninguém viu
  const vigente = gravado && estaVigente(gravado.validoAte, contexto.hoje) ? gravado : null;
  const nome = doCatalogo?.nome || linha.nome || codigo;
  const base = { numero: linha.numero, sku: codigo, nome, precoAtualCentavos: vigente?.centavos ?? null };
  const erros = errosDoCodigo(linha, doCatalogo, contexto.catalogo.ativo, repetidos);

  if (!linha.preco) {
    if (linha.validade) erros.push('validade preenchida sem preço');
    return {
      analisada: {
        ...base, precoNovoCentavos: null, precoRiscadoCentavos: null, descontoPct: 0, variacao: null, validoAte: null,
        ignorada: erros.length === 0, erros,
      },
      aGravar: null,
    };
  }

  const precoNovo = capturarErro(() => lerPrecoEmCentavos(linha.preco), erros);
  const validoAte = capturarErro(() => lerValidade(linha.validade), erros) ?? null;
  if (validoAte && validoAte < contexto.hoje) erros.push('validade já passou');

  const atualizado = precoNovo !== undefined && erros.length === 0 ? atualizarPreco(vigente, precoNovo) : null;
  return {
    analisada: {
      ...base,
      precoNovoCentavos: precoNovo ?? null,
      precoRiscadoCentavos: atualizado?.anteriorCentavos ?? null,
      descontoPct: atualizado ? descontoPercentual(atualizado.anteriorCentavos, atualizado.centavos) : 0,
      variacao: atualizado?.variacao ?? null,
      validoAte,
      ignorada: false,
      erros,
    },
    aGravar: atualizado
      ? {
        sku: codigo, nome, peso: doCatalogo?.peso || linha.peso, preco: atualizado, validoAte,
        precoEsperadoCentavos: gravado?.centavos ?? null,
      }
      : null,
  };
}

/** O código decide o produto. Nome que não bate com o código barra a linha (sinal de linha trocada). */
function errosDoCodigo(
  linha: LinhaPlanilha, doCatalogo: ProdutoCatalogo | null, catalogoAtivo: boolean, repetidos: ReadonlySet<string>,
): string[] {
  if (!linha.codigo) return ['código vazio'];
  if (repetidos.has(linha.codigo)) return ['código repetido na planilha'];
  if (!catalogoAtivo) return [];
  if (!doCatalogo) return [`código "${linha.codigo}" não existe no catálogo`];
  if (linha.nome && !mesmoNome(linha.nome, doCatalogo.nome)) {
    return [`o código é de "${doCatalogo.nome}", mas a linha diz "${linha.nome}"`];
  }
  return [];
}

const mesmoNome = (a: string, b: string) => normalizarCabecalho(a) === normalizarCabecalho(b);

/** Lê um valor; se for inválido, anota a mensagem e segue analisando as outras colunas. */
function capturarErro<T>(ler: () => T, erros: string[]): T | undefined {
  try {
    return ler();
  } catch (erro) {
    if (!(erro instanceof ErroValidacao)) throw erro;
    erros.push(erro.message);
    return undefined;
  }
}

function codigosRepetidos(linhas: readonly LinhaPlanilha[]): Set<string> {
  const vistos = new Set<string>();
  const repetidos = new Set<string>();
  for (const { codigo } of linhas) {
    if (codigo && vistos.has(codigo)) repetidos.add(codigo);
    vistos.add(codigo);
  }
  return repetidos;
}

function resumir(linhas: readonly LinhaAnalisada[]): ResumoImportacao {
  const contar = (v: Variacao) => linhas.filter((l) => l.variacao === v).length;
  return {
    total: linhas.length,
    novos: contar('novo'),
    baixas: contar('baixa'),
    altas: contar('alta'),
    iguais: contar('igual'),
    ignoradas: linhas.filter((l) => l.ignorada).length,
    comErro: linhas.filter((l) => l.erros.length > 0).length,
  };
}

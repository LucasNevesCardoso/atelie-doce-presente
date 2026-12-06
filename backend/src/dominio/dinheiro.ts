import { ErroValidacao } from './erros.ts';

/** Teto de sanidade: evita importar "8990" achando que era "89,90" num produto de vitrine. */
export const PRECO_MAXIMO_CENTAVOS = 10_000_00;

interface PartesNumero {
  inteiro: string;
  fracao: string | null;
  separadorMilhar: string | null;
}

/**
 * Lê um preço escrito como na planilha e devolve centavos (inteiro, sem erro de ponto flutuante).
 * Aceita "89,90", "R$ 89,90", "1.299,90", "1,299.90", "89.9", "1.299" (milhar) e "89".
 */
export function lerPrecoEmCentavos(texto: string): number {
  const limpo = texto.replace(/R\$/gi, '').replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(limpo)) throw new ErroValidacao(`preço inválido: "${texto.trim()}"`);

  const partes = decompor(limpo);
  if (!inteiroValido(partes) || !fracaoValida(partes.fracao)) {
    throw new ErroValidacao(`preço inválido: "${texto.trim()}"`);
  }

  const reais = Number(partes.inteiro.replace(/[.,]/g, ''));
  const centavos = reais * 100 + Number((partes.fracao ?? '').padEnd(2, '0'));
  if (centavos <= 0) throw new ErroValidacao('o preço precisa ser maior que zero');
  if (centavos > PRECO_MAXIMO_CENTAVOS) throw new ErroValidacao(`preço alto demais: "${texto.trim()}"`);
  return centavos;
}

function decompor(valor: string): PartesNumero {
  const temVirgula = valor.includes(',');
  const temPonto = valor.includes('.');

  if (temVirgula && temPonto) {
    const decimal = valor.lastIndexOf(',') > valor.lastIndexOf('.') ? ',' : '.';
    return separarNoDecimal(valor, decimal, decimal === ',' ? '.' : ',');
  }
  if (temVirgula) return separarNoDecimal(valor, ',', null);
  if (temPonto) {
    const umSoPonto = valor.indexOf('.') === valor.lastIndexOf('.');
    const digitosDepois = valor.length - valor.lastIndexOf('.') - 1;
    // "89.9" e "89.90" são decimais; "1.299" e "1.299.000" são milhar (jeito brasileiro)
    return umSoPonto && digitosDepois <= 2
      ? separarNoDecimal(valor, '.', null)
      : { inteiro: valor, fracao: null, separadorMilhar: '.' };
  }
  return { inteiro: valor, fracao: null, separadorMilhar: null };
}

function separarNoDecimal(valor: string, decimal: string, separadorMilhar: string | null): PartesNumero {
  const posicao = valor.lastIndexOf(decimal);
  return { inteiro: valor.slice(0, posicao), fracao: valor.slice(posicao + 1), separadorMilhar };
}

function inteiroValido({ inteiro, separadorMilhar }: PartesNumero): boolean {
  if (!separadorMilhar) return /^\d+$/.test(inteiro);
  const grupo = separadorMilhar === '.' ? '\\.' : ',';
  return new RegExp(`^\\d{1,3}(${grupo}\\d{3})*$`).test(inteiro);
}

function fracaoValida(fracao: string | null): boolean {
  return fracao === null || /^\d{1,2}$/.test(fracao);
}

/** 129990 → "R$ 1.299,90" */
export function formatarReais(centavos: number): string {
  const reais = Math.floor(centavos / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = String(centavos % 100).padStart(2, '0');
  return `R$ ${reais},${resto}`;
}

// Espelho dos preços em CSV (PRECOS_CSV): mesmo formato de precos-aprovados.csv, que o build do site lê.
// UTF-8 sem BOM, vírgula, LF, cabeçalho fixo. Gravação atômica: arquivo temporário na mesma pasta + rename.
import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { setTimeout as aguardar } from 'node:timers/promises';
import type { EspelhoPrecos, LinhaEspelhoPreco } from '../aplicacao/portas.ts';

export const CABECALHO_ESPELHO = 'sku,produto,peso,preco_venda,valido_ate,aprovado_por';

/** Texto que planilhas abririam como fórmula ganha um apóstrofo na frente. */
const INICIO_DE_FORMULA = /^[=+\-@\t\r]/;

/** texto: false = valor gerado aqui ou chave (sku), que precisa sair igual para o site casar; só leva aspas se precisar. */
function campo(valor: string, { texto = true } = {}): string {
  const seguro = texto && INICIO_DE_FORMULA.test(valor) ? `'${valor}` : valor;
  return /[",\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

/** Centavos → "89.90" (ponto decimal, sem milhar: o build do site lê assim). */
function reais(centavos: number): string {
  return (centavos / 100).toFixed(2);
}

export function textoDoEspelho(linhas: readonly LinhaEspelhoPreco[]): string {
  const corpo = linhas.map((l) => [
    campo(l.sku, { texto: false }),
    campo(l.produto),
    campo(l.peso),
    campo(reais(l.precoCentavos), { texto: false }),
    campo(l.validoAte ?? '', { texto: false }),
    campo(l.aprovadoPor),
  ].join(','));
  return [CABECALHO_ESPELHO, ...corpo].map((linha) => `${linha}\n`).join('');
}

/** Erros de arquivo preso (Windows: aberto no Excel ou em outro programa) que passam se esperar um pouco. */
const ARQUIVO_PRESO = new Set(['EPERM', 'EBUSY', 'EACCES']);
/** Esperas entre as tentativas de troca do arquivo: ~1 s no total antes de avisar o painel. */
const ESPERAS_MS = [100, 300, 600];

export interface OpcoesEspelhoCsv {
  /** Só para testes: troca do arquivo e espera. */
  readonly renomear?: (de: string, para: string) => Promise<void>;
  readonly esperar?: (ms: number) => Promise<unknown>;
}

export function espelhoCsv(destino: string, opcoes: OpcoesEspelhoCsv = {}): EspelhoPrecos {
  const renomear = opcoes.renomear ?? rename;
  const esperar = opcoes.esperar ?? aguardar;

  async function trocar(temporario: string): Promise<void> {
    for (let tentativa = 0; ; tentativa++) {
      try {
        await renomear(temporario, destino);
        return;
      } catch (erro) {
        const codigo = (erro as NodeJS.ErrnoException | null)?.code ?? '';
        const espera = ESPERAS_MS[tentativa];
        if (!ARQUIVO_PRESO.has(codigo) || espera === undefined) throw erro;
        await esperar(espera);
      }
    }
  }

  return {
    async gravar(linhas) {
      const temporario = join(dirname(destino), `.${basename(destino)}.${randomBytes(6).toString('hex')}.tmp`);
      try {
        await writeFile(temporario, textoDoEspelho(linhas), { encoding: 'utf8', flag: 'wx' });
        await trocar(temporario);
      } catch (erro) {
        await rm(temporario, { force: true }).catch(() => {});
        throw erro;
      }
    },
  };
}

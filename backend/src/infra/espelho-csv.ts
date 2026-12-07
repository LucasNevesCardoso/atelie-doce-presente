// Espelho dos preços em CSV (PRECOS_CSV): mesmo formato de precos-aprovados.csv, que o build do site lê.
// UTF-8 sem BOM, vírgula, LF, cabeçalho fixo. Gravação atômica: arquivo temporário na mesma pasta + rename.
import { randomBytes } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { EspelhoPrecos, LinhaEspelhoPreco } from '../aplicacao/portas.ts';

export const CABECALHO_ESPELHO = 'sku,produto,peso,preco_venda,valido_ate,aprovado_por';

/** Texto que planilhas abririam como fórmula ganha um apóstrofo na frente. */
const INICIO_DE_FORMULA = /^[=+\-@\t\r]/;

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
    campo(l.sku),
    campo(l.produto),
    campo(l.peso),
    campo(reais(l.precoCentavos), { texto: false }),
    campo(l.validoAte ?? '', { texto: false }),
    campo(l.aprovadoPor),
  ].join(','));
  return [CABECALHO_ESPELHO, ...corpo].map((linha) => `${linha}\n`).join('');
}

export function espelhoCsv(destino: string): EspelhoPrecos {
  return {
    async gravar(linhas) {
      const temporario = join(dirname(destino), `.${basename(destino)}.${randomBytes(6).toString('hex')}.tmp`);
      try {
        await writeFile(temporario, textoDoEspelho(linhas), { encoding: 'utf8', flag: 'wx' });
        await rename(temporario, destino);
      } catch (erro) {
        await rm(temporario, { force: true }).catch(() => {});
        throw erro;
      }
    },
  };
}

import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Senhas, Tokens } from '../aplicacao/portas.ts';

// scrypt (memória-dura): N = 2^15, r = 8, p = 1 → ~32 MB por verificação
const CUSTO_LOG2 = 15;
const BLOCO = 8;
const PARALELO = 1;
const TAMANHO_CHAVE = 32;

function derivar(senha: string, sal: Buffer, opcoes: ScryptOptions, tamanho = TAMANHO_CHAVE): Promise<Buffer> {
  return new Promise((ok, falha) => {
    scrypt(senha.normalize('NFC'), sal, tamanho, { ...opcoes, maxmem: 128 * 1024 * 1024 }, (erro, chave) => (erro ? falha(erro) : ok(chave)));
  });
}

/** Hash no formato "scrypt$N$r$p$sal$chave" (base64url), com sal aleatório por senha. */
export const senhasScrypt: Senhas = {
  async gerarHash(senha) {
    const sal = randomBytes(16);
    const chave = await derivar(senha, sal, { N: 2 ** CUSTO_LOG2, r: BLOCO, p: PARALELO });
    return ['scrypt', CUSTO_LOG2, BLOCO, PARALELO, sal.toString('base64url'), chave.toString('base64url')].join('$');
  },

  async conferir(senha, hash) {
    const partes = hash.split('$');
    if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
    const [, custo, bloco, paralelo, salB64, chaveB64] = partes;
    const esperada = Buffer.from(chaveB64, 'base64url');
    if (esperada.length === 0) return false;
    try {
      const obtida = await derivar(senha, Buffer.from(salB64, 'base64url'), {
        N: 2 ** Number(custo), r: Number(bloco), p: Number(paralelo),
      }, esperada.length);
      return timingSafeEqual(obtida, esperada);
    } catch {
      return false; // parâmetros corrompidos no hash
    }
  },
};

/** Token de sessão: 256 bits aleatórios; no banco fica só o SHA-256. */
export const tokensAleatorios: Tokens = {
  gerar: () => randomBytes(32).toString('base64url'),
  hash: (token) => createHash('sha256').update(token).digest('hex'),
};

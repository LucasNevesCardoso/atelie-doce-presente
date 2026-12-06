// IP de quem fez o pedido, para o limite de tentativas de login e o captcha.
import type { IncomingHttpHeaders } from 'node:http';
import { BlockList, isIP } from 'node:net';

/** "nenhum": só o IP da conexão. "cloudflare": confia em CF-Connecting-IP quando a conexão vem da Cloudflare. */
export type ProxyConfiavel = 'nenhum' | 'cloudflare';

/**
 * Faixas publicadas pela Cloudflare (https://www.cloudflare.com/ips-v4 e /ips-v6, conferidas em 06/12/2026).
 * Também vale a conexão local (127.0.0.1 e ::1): é por onde chega o Cloudflare Tunnel.
 */
const FAIXAS_CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22', '127.0.0.0/8',
];
const FAIXAS_CLOUDFLARE_V6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32', '::1/128',
];

const CLOUDFLARE = new BlockList();
for (const faixa of FAIXAS_CLOUDFLARE_V4) { const [rede, bits] = faixa.split('/'); CLOUDFLARE.addSubnet(rede!, Number(bits), 'ipv4'); }
for (const faixa of FAIXAS_CLOUDFLARE_V6) { const [rede, bits] = faixa.split('/'); CLOUDFLARE.addSubnet(rede!, Number(bits), 'ipv6'); }

/** "::ffff:1.2.3.4" (IPv4 dentro de IPv6) vira "1.2.3.4". */
function normalizar(ip: string): string {
  const mapeado = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return mapeado ? mapeado[1]! : ip;
}

function vemDaCloudflare(ip: string): boolean {
  const versao = isIP(ip);
  return versao !== 0 && CLOUDFLARE.check(ip, versao === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Sem proxy configurado, CF-Connecting-IP é ignorado (qualquer um poderia inventá-lo).
 * Com "cloudflare", ele só vale se a conexão vier de uma faixa da Cloudflare e trouxer um único IP válido.
 */
export function ipDoCliente(ipConexao: string | undefined, cabecalhos: IncomingHttpHeaders, proxy: ProxyConfiavel): string {
  if (!ipConexao) return 'desconhecido';
  const conexao = normalizar(ipConexao);
  if (proxy !== 'cloudflare' || !vemDaCloudflare(conexao)) return conexao;
  const informado = cabecalhos['cf-connecting-ip'];
  return typeof informado === 'string' && isIP(informado) ? normalizar(informado) : conexao;
}

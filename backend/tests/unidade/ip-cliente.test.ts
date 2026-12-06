import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chaveDoLimite } from '../../src/aplicacao/limite-tentativas.ts';
import { ipDoCliente } from '../../src/http/ip-cliente.ts';

const CF_V4 = '172.70.1.20'; // 172.64.0.0/13, faixa publicada pela Cloudflare
const CF_V6 = '2606:4700:10::ac43:1';
const cf = (ip: string) => ({ 'cf-connecting-ip': ip });

describe('IP do cliente (PROXY_CONFIAVEL)', () => {
  it('sem proxy configurado, CF-Connecting-IP é ignorado', () => {
    assert.equal(ipDoCliente(CF_V4, cf('203.0.113.9'), 'nenhum'), CF_V4);
    assert.equal(ipDoCliente('127.0.0.1', cf('203.0.113.9'), 'nenhum'), '127.0.0.1');
  });

  it('modo cloudflare: conexão da Cloudflare usa o IP do cliente', () => {
    assert.equal(ipDoCliente(CF_V4, cf('203.0.113.9'), 'cloudflare'), '203.0.113.9');
    assert.equal(ipDoCliente(CF_V6, cf('2001:db8::7'), 'cloudflare'), '2001:db8::7');
    assert.equal(ipDoCliente(`::ffff:${CF_V4}`, cf('203.0.113.9'), 'cloudflare'), '203.0.113.9');
  });

  it('modo cloudflare: Cloudflare Tunnel (conexão local) também vale', () => {
    assert.equal(ipDoCliente('127.0.0.1', cf('203.0.113.9'), 'cloudflare'), '203.0.113.9');
    assert.equal(ipDoCliente('::1', cf('203.0.113.9'), 'cloudflare'), '203.0.113.9');
  });

  it('modo cloudflare: conexão de fora da Cloudflare não escolhe o próprio IP', () => {
    assert.equal(ipDoCliente('203.0.113.50', cf('198.51.100.7'), 'cloudflare'), '203.0.113.50');
    assert.equal(ipDoCliente('2001:db8::50', cf('198.51.100.7'), 'cloudflare'), '2001:db8::50');
  });

  it('modo cloudflare: cabeçalho ausente, repetido ou inválido fica com o IP da conexão', () => {
    for (const valor of [undefined, '', 'abc', '1.2.3.4, 5.6.7.8', '1.2.3.4 ', '999.1.1.1', ['1.2.3.4', '5.6.7.8']]) {
      assert.equal(ipDoCliente(CF_V4, { 'cf-connecting-ip': valor }, 'cloudflare'), CF_V4, String(valor));
    }
  });

  it('IPv4 escrito como IPv6 vira IPv4', () => {
    assert.equal(ipDoCliente('::ffff:203.0.113.9', {}, 'nenhum'), '203.0.113.9');
    assert.equal(ipDoCliente(CF_V4, cf('::ffff:203.0.113.9'), 'cloudflare'), '203.0.113.9');
  });

  it('sem endereço na conexão', () => {
    assert.equal(ipDoCliente(undefined, cf('203.0.113.9'), 'nenhum'), 'desconhecido');
  });
});

describe('chave do limite de tentativas', () => {
  it('IPv4: um endereço por chave', () => {
    assert.equal(chaveDoLimite('203.0.113.9'), 'ip:203.0.113.9');
    assert.notEqual(chaveDoLimite('203.0.113.9'), chaveDoLimite('203.0.113.10'));
  });

  it('IPv6: a mesma rede /64 divide a chave (trocar o fim do endereço não zera o limite)', () => {
    assert.equal(chaveDoLimite('2001:db8:1:2::1'), chaveDoLimite('2001:db8:1:2:ffff:ffff:ffff:ffff'));
    assert.equal(chaveDoLimite('2001:DB8:1:2::1'), chaveDoLimite('2001:db8:1:2:0:0:0:9'));
    assert.notEqual(chaveDoLimite('2001:db8:1:2::1'), chaveDoLimite('2001:db8:1:3::1'));
  });

  it('valor que não é IP ainda tem chave própria', () => {
    assert.equal(chaveDoLimite('desconhecido'), 'ip:desconhecido');
  });
});

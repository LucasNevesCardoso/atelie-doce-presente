import { api } from '../api.ts';
import { el } from '../dom.ts';
import { dataCurta, dataHora, textoDoResumo } from '../formato.ts';
import type { Importacao, PrecoNoPainel } from '../tipos.ts';
import { celulaPreco, tabela, tag } from './componentes.ts';

export async function telaPrecos(): Promise<HTMLElement> {
  const { precos } = await api.precos();
  return el('section', { class: 'cartao' },
    el('h2', {}, 'Preços atuais'),
    el('p', { class: 'ajuda' }, 'O site mostra só os preços dentro da validade. Os vencidos aparecem aqui marcados.'),
    tabela(['Produto', 'Peso', 'Preço no site', 'Validade', 'Atualizado em'], precos.map(linhaDePreco),
      'Nenhum preço importado ainda. O site mostra "consulte".'),
  );
}

function linhaDePreco(p: PrecoNoPainel): HTMLTableRowElement {
  return el('tr', { class: p.vigente ? undefined : 'linha-vencida' },
    el('td', {}, el('span', { class: 'nome' }, p.nome), el('span', { class: 'sku' }, p.sku)),
    el('td', {}, p.peso || '—'),
    el('td', {}, celulaPreco(p.precoCentavos, p.precoAnteriorCentavos, p.descontoPct)),
    el('td', {}, dataCurta(p.validoAte), !p.vigente && tag('Vencido', 'tag-erro')),
    el('td', {}, dataHora(p.atualizadoEm)),
  );
}

export async function telaHistorico(): Promise<HTMLElement> {
  const { importacoes } = await api.importacoes();
  return el('section', { class: 'cartao' },
    el('h2', {}, 'Histórico de importações'),
    tabela(['Quando', 'Quem', 'Arquivo', 'O que mudou'], importacoes.map(linhaDeImportacao), 'Nenhuma importação ainda.'),
  );
}

function linhaDeImportacao(i: Importacao): HTMLTableRowElement {
  return el('tr', {},
    el('td', {}, dataHora(i.criadaEm)),
    el('td', {}, i.usuario),
    el('td', {}, i.arquivoNome),
    el('td', {}, textoDoResumo(i.resumo)),
  );
}

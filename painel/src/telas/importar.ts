import { analiseDoErro, api, ErroApi, URL_MODELO_PLANILHA } from '../api.ts';
import { aviso, el, trocarConteudo } from '../dom.ts';
import {
  avisosDaImportacao, dataCurta, paraBase64, reais, rotuloDaLinha, TAMANHO_MAXIMO_PLANILHA, temOQueImportar, textoDoResumo,
} from '../formato.ts';
import type { Analise, LinhaAnalisada } from '../tipos.ts';
import { celulaPreco, tabela, tag } from './componentes.ts';

interface Planilha {
  readonly nome: string;
  readonly base64: string;
  /** Assinatura da última prévia: a confirmação grava exatamente o que ela mostrou. */
  assinatura: string | null;
}

/**
 * Importação em dois passos: a prévia mostra o que vai mudar (sem gravar);
 * só "Confirmar" grava, e só se a planilha inteira estiver sem erro.
 */
export function telaImportar(aoImportar: () => void, aoPerderSessao: () => void): HTMLElement {
  let planilha: Planilha | null = null;

  const arquivo = el('input', {
    id: 'arquivo', type: 'file',
    accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv',
  });
  const mensagem = el('div', { class: 'mensagem' });
  const resultado = el('div', { class: 'resultado' });
  const confirmar = el('button', { type: 'button', class: 'botao botao-principal', disabled: true }, 'Confirmar importação');
  const cancelar = el('button', { type: 'button', class: 'botao', disabled: true }, 'Descartar');

  const limpar = () => {
    planilha = null;
    arquivo.value = '';
    confirmar.disabled = true;
    cancelar.disabled = true;
    trocarConteudo(resultado);
  };

  const tratarErro = (erro: unknown) => {
    if (erro instanceof ErroApi && erro.status === 401) return aoPerderSessao();
    const analise = analiseDoErro(erro);
    if (analise) mostrarAnalise(resultado, analise);
    trocarConteudo(mensagem, aviso(erro instanceof Error ? erro.message : 'Algo deu errado.', 'erro'));
  };

  async function gerarPrevia(): Promise<void> {
    if (!planilha) return;
    confirmar.disabled = true;
    planilha.assinatura = null;
    trocarConteudo(mensagem, aviso('Conferindo a planilha…'));
    try {
      const analise = await api.previa(planilha.base64);
      planilha.assinatura = analise.assinatura;
      mostrarAnalise(resultado, analise);
      const pronta = temOQueImportar(analise.resumo, analise.valida);
      confirmar.disabled = !pronta;
      cancelar.disabled = false;
      trocarConteudo(mensagem, pronta
        ? aviso('Confira as mudanças abaixo. Nada foi gravado ainda.', 'info')
        : aviso(analise.valida
          ? 'Nenhum preço preenchido. Preencha a coluna preco_venda e envie de novo.'
          : 'Corrija as linhas com erro e envie a planilha de novo. Nada foi gravado.', 'erro'));
    } catch (erro) {
      tratarErro(erro);
    }
  }

  arquivo.addEventListener('change', async () => {
    const escolhido = arquivo.files?.[0];
    trocarConteudo(resultado);
    if (!escolhido) return;
    if (escolhido.size > TAMANHO_MAXIMO_PLANILHA) {
      trocarConteudo(mensagem, aviso('A planilha passa de 1 MB. Use o modelo do painel.', 'erro'));
      return;
    }
    planilha = { nome: escolhido.name, base64: paraBase64(new Uint8Array(await escolhido.arrayBuffer())), assinatura: null };
    await gerarPrevia();
  });

  confirmar.addEventListener('click', async () => {
    if (!planilha?.assinatura) return;
    confirmar.disabled = true;
    trocarConteudo(mensagem, aviso('Gravando os preços…'));
    try {
      const resposta = await api.importar(planilha.base64, planilha.nome, planilha.assinatura);
      limpar();
      trocarConteudo(mensagem, ...avisosDaImportacao(resposta).map((a) => aviso(a.texto, a.tipo)));
      aoImportar();
    } catch (erro) {
      if (erro instanceof ErroApi && erro.status === 409) {
        await gerarPrevia();
        trocarConteudo(mensagem, aviso(`${erro.message} A prévia abaixo já foi atualizada.`, 'erro'));
        return;
      }
      tratarErro(erro);
    }
  });

  cancelar.addEventListener('click', () => {
    limpar();
    trocarConteudo(mensagem);
  });

  return el('section', { class: 'cartao' },
    el('h2', {}, 'Importar preços'),
    el('ol', { class: 'passos-ajuda' },
      el('li', {}, el('a', { href: URL_MODELO_PLANILHA, download: 'precos-modelo.xlsx' }, 'Baixe a planilha padrão'),
        ' (já vem com o código de cada produto e os preços em vigor).'),
      el('li', {}, 'Preencha só as colunas amarelas: preco_venda e, se quiser, valido_ate. Preço em branco mantém o atual.'),
      el('li', {}, 'Envie a planilha aqui, confira a prévia e confirme.'),
    ),
    el('p', { class: 'ajuda' },
      'O produto é identificado pelo código. Quando o preço baixa, o site mostra o antigo riscado e o novo em destaque; ',
      'quando sobe, só troca o valor.'),
    el('div', { class: 'linha-acoes' },
      el('label', { for: 'arquivo', class: 'botao' }, 'Escolher planilha'), arquivo,
      confirmar, cancelar,
    ),
    mensagem,
    resultado,
  );
}

function mostrarAnalise(alvo: HTMLElement, analise: Analise): void {
  const linhas = analise.linhas.map(linhaDaPrevia);
  trocarConteudo(alvo,
    el('p', { class: 'resumo' }, textoDoResumo(analise.resumo)),
    tabela(['Linha', 'Produto (código)', 'Hoje', 'Na planilha', 'Como fica no site', 'Validade', 'Situação'], linhas,
      'Planilha vazia.'),
  );
}

function linhaDaPrevia(linha: LinhaAnalisada): HTMLTableRowElement {
  const rotulo = rotuloDaLinha(linha);
  const comErro = linha.erros.length > 0;
  const classe = comErro ? 'linha-erro' : linha.ignorada ? 'linha-mantida' : undefined;
  return el('tr', { class: classe },
    el('td', { class: 'numero' }, String(linha.numero)),
    el('td', {}, el('span', { class: 'nome' }, linha.nome || '—'), el('span', { class: 'sku' }, linha.sku || 'sem código')),
    el('td', {}, linha.precoAtualCentavos === null ? '—' : reais(linha.precoAtualCentavos)),
    el('td', {}, linha.precoNovoCentavos === null ? (linha.ignorada ? 'em branco' : '—') : reais(linha.precoNovoCentavos)),
    el('td', {}, comErro || linha.precoNovoCentavos === null
      ? '—'
      : celulaPreco(linha.precoNovoCentavos, linha.precoRiscadoCentavos, linha.descontoPct)),
    el('td', {}, linha.ignorada ? '—' : dataCurta(linha.validoAte)),
    el('td', {}, tag(rotulo.texto, rotulo.classe), comErro && el('span', { class: 'erros' }, linha.erros.join('; '))),
  );
}

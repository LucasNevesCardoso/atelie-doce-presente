// Lista do pedido + mensagem pronta para o WhatsApp (sem checkout, sem dados guardados no servidor).
import { nomeComPeso, nomeSemPeso, type Produto } from './arte';
import { reduz, voo } from './motion';
import { EVENTO_PRECOS, precoHtml, precoTexto, reais } from './preco';
import { lerPedidoSalvo, MAX_QTD, qtdItens, rotuloPedido } from './sessao';
import { modal } from './foco';

const CHAVE = 'adp-pedido';
type Itens = Map<string, number>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, classe = '', texto = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

export interface Pedido { add(sku: string, origem?: DOMRect | null, arte?: string): void; abrir(): void }

export function iniciarPedido(produtos: Produto[], whatsapp: string, arte: (p: Produto) => string): Pedido {
  const porSku = new Map(produtos.map((p) => [p.sku, p]));
  const itens: Itens = lerPedidoSalvo(sessionStorage.getItem(CHAVE), porSku);

  const gav = document.getElementById('pedido')!;
  const lista = gav.querySelector<HTMLUListElement>('.itens')!;
  const vazio = gav.querySelector<HTMLElement>('.vazio-ped')!;
  const enviar = document.getElementById('enviar') as HTMLAnchorElement;
  const nota = gav.querySelector<HTMLElement>('.nota-num')!;
  const resumo = gav.querySelector<HTMLElement>('.resumo')!;
  const badges = [...document.querySelectorAll<HTMLElement>('[data-badge]')];
  const abridores = [...document.querySelectorAll<HTMLElement>('[data-abrir-pedido]')];
  const barra = document.getElementById('barra');
  const folha = gav.querySelector<HTMLElement>('.folha')!;
  const fecharBtn = gav.querySelector<HTMLElement>('.fechar')!;
  const dialogo = modal(gav, folha);

  const total = () => [...itens.values()].reduce((a, b) => a + b, 0);
  const salvar = () => sessionStorage.setItem(CHAVE, JSON.stringify([...itens]));
  const temTodosOsPrecos = () => [...itens.keys()].every((s) => porSku.get(s)!.preco !== null);
  const somaCentavos = () => [...itens].reduce((a, [s, q]) => a + Math.round(porSku.get(s)!.preco! * 100) * q, 0);

  function mensagem() {
    const entrega = (gav.querySelector<HTMLInputElement>('input[name="entrega"]:checked')?.value) || 'combinar';
    const linhas = [...itens].map(([sku, q]) => {
      const p = porSku.get(sku)!;
      return `• ${q}x ${nomeComPeso(p)}${p.preco ? ` · ${precoTexto(p)} cada` : ''}`;
    });
    const soma = temTodosOsPrecos() ? somaCentavos() : 0;
    return [
      'Olá! Vim pelo site do Ateliê Doce Presente e quero fazer um pedido:',
      '',
      ...linhas,
      '',
      soma ? `Total pelo site: ${reais(soma / 100)} (confirmar)` : 'Pode me passar o preço e a disponibilidade?',
      entrega === 'retirada' ? 'Prefiro retirar.' : 'Quero combinar a entrega.',
    ].join('\n');
  }

  function link() {
    const txt = encodeURIComponent(mensagem());
    return whatsapp ? `https://wa.me/${whatsapp}?text=${txt}` : `https://wa.me/?text=${txt}`;
  }

  function atualizar(pop = false) {
    const n = total();
    for (const b of badges) {
      b.textContent = String(n);
      b.classList.toggle('on', n > 0);
      if (pop && !reduz) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    }
    for (const a of abridores) a.setAttribute('aria-label', rotuloPedido(n));
    barra?.classList.toggle('tem', n > 0);
    document.querySelectorAll<HTMLElement>('.mais[data-sku]').forEach((m) => {
      const q = itens.get(m.dataset.sku!) || 0;
      m.classList.toggle('tem', q > 0);
      m.querySelector('.qt')!.textContent = String(q);
    });
    lista.replaceChildren(...[...itens].map(([sku, q]) => linha(porSku.get(sku)!, q)));
    vazio.hidden = n > 0;
    enviar.setAttribute('aria-disabled', String(n === 0));
    enviar.href = n ? link() : '#';
    const [qt, valor] = resumo.children;
    qt.textContent = qtdItens(n);
    valor.textContent = n && temTodosOsPrecos() ? reais(somaCentavos() / 100) : 'preço: consulte';
  }

  // Uma linha da lista: texto dos dados sempre por textContent; o preço é HTML só com números formatados.
  function linha(p: Produto, q: number) {
    const li = el('li');
    li.style.setProperty('--c', p.cor);
    const img = el('img'); img.src = arte(p); img.alt = '';
    const s = el('div', 's', p.peso ? `${p.peso} · ` : '');
    s.insertAdjacentHTML('beforeend', precoHtml(p));
    const qtd = el('div', 'qtd');
    for (const [d, rotulo, txt] of [[-1, `Tirar um ${p.curto}`, '−'], [1, `Adicionar mais um ${p.curto}`, '+']] as const) {
      const b = el('button', '', txt); b.type = 'button'; b.dataset.d = String(d); b.setAttribute('aria-label', rotulo);
      b.addEventListener('click', () => mudar(p.sku, d));
      qtd.append(b);
      if (d < 0) qtd.append(el('output', '', String(q)));
    }
    const info = el('div');
    info.append(el('div', 'n', nomeSemPeso(p)), s);
    li.append(img, info, qtd);
    return li;
  }

  function mudar(sku: string, d: number) {
    const pos = [...itens.keys()].indexOf(sku);
    const nq = Math.min(MAX_QTD, (itens.get(sku) || 0) + d);
    if (nq <= 0) itens.delete(sku); else itens.set(sku, nq);
    salvar(); atualizar();
    // a lista foi redesenhada: o foco fica no mesmo botão (ou no item vizinho / em Fechar), nunca no body
    const alvo = lista.children[Math.min(pos, lista.children.length - 1)];
    (alvo?.querySelector<HTMLElement>(`button[data-d="${itens.has(sku) ? d : -1}"]`) ?? fecharBtn).focus();
  }

  // voo até o contador (spec: 900 ms, 3 quadros-chave)
  function voar(origem: DOMRect, src: string, fim: () => void) {
    const alvoEl = [...document.querySelectorAll<HTMLElement>('[data-alvo-voo]')].find((e) => e.offsetParent !== null);
    if (!alvoEl || reduz) { fim(); return; }
    const a = alvoEl.getBoundingClientRect();
    const im = document.createElement('img');
    im.src = src; im.className = 'voo'; im.alt = '';
    Object.assign(im.style, { left: origem.left + 'px', top: origem.top + 'px', width: origem.width + 'px', height: origem.height + 'px' });
    document.body.appendChild(im);
    const dx = a.left + a.width / 2 - (origem.left + origem.width / 2);
    const dy = a.top + a.height / 2 - (origem.top + origem.height / 2);
    const k = Math.min(0.2, 30 / origem.height), lift = Math.min(160, 0.35 * Math.abs(dy) + 60);
    const anim = im.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - lift}px) scale(${0.45 + k}) rotate(-10deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-18deg)`, opacity: 0.15 },
    ], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' });
    void voo;
    anim.onfinish = () => {
      im.remove();
      alvoEl.classList.remove('chip-bump'); void alvoEl.offsetWidth; alvoEl.classList.add('chip-bump');
      fim();
    };
  }

  // gaveta = diálogo modal: foco preso na folha, página por trás inerte, foco volta a quem abriu
  function abrir() {
    if (gav.classList.contains('aberto')) return;
    gav.classList.add('aberto'); gav.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    dialogo.abrir(fecharBtn);
  }
  function fechar() {
    if (!gav.classList.contains('aberto')) return;
    gav.classList.remove('aberto'); gav.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    dialogo.fechar(abridores.find((a) => a.getClientRects().length));
  }
  gav.querySelectorAll('.fechar, .fundo').forEach((b) => b.addEventListener('click', fechar));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  abridores.forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); abrir(); }));
  gav.querySelectorAll('input[name="entrega"]').forEach((i) => i.addEventListener('change', () => atualizar()));
  enviar.addEventListener('click', (e) => { if (!total()) e.preventDefault(); });
  if (!whatsapp) nota.hidden = false;

  atualizar();
  document.addEventListener(EVENTO_PRECOS, () => atualizar());

  return {
    add(sku, origem, src) {
      const p = porSku.get(sku); if (!p) return;
      itens.set(sku, Math.min(MAX_QTD, (itens.get(sku) || 0) + 1)); salvar();
      if (origem && src) voar(origem, src, () => atualizar(true)); else atualizar(true);
    },
    abrir,
  };
}

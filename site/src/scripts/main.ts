import { reduz, aoVer } from './motion';
import { svgCaixa, carregarImagem, recorte, type Produto, type Atlas } from './arte';
import { iniciarPedido } from './pedido';
import { iniciarCatalogo, mostrarPrecosNoCatalogo } from './catalogo';
import { aplicarPrecos, buscarPrecos, EVENTO_PRECOS } from './preco';
import { iniciarPorDentro, type Enfeite } from './pordentro';

interface Dados { produtos: Produto[]; contato: { whatsapp: string }; atlas: Atlas | null; enfeites: Enfeite[]; apiPrecos: string }
const dados: Dados = JSON.parse(document.getElementById('dados')!.textContent!);
const destaques = dados.produtos.filter((p) => p.destaque).sort((a, b) => a.destaque - b.destaque);
const porSku = new Map(dados.produtos.map((p) => [p.sku, p]));
document.documentElement.classList.add('js');

// ---------- arte: foto do atlas (quando carregado) ou caixa provisória ----------
let atlasImg: HTMLImageElement | null = null;
const atlasP = dados.atlas ? carregarImagem(dados.atlas.src).then((im) => (atlasImg = im)) : Promise.resolve(null);
const cache = new Map<string, string>();
const heroArte = new Map<string, string>();
function arte(p: Produto): string {
  if (p.foto && atlasImg) {
    let u = cache.get(p.sku);
    if (!u) { u = recorte(p.foto, atlasImg, 360).toDataURL('image/png'); cache.set(p.sku, u); }
    return u;
  }
  return heroArte.get(p.sku) || 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgCaixa(p));
}
const arteSku = (sku: string) => arte(porSku.get(sku)!);

const pedido = iniciarPedido(dados.produtos, dados.contato.whatsapp, arte);
iniciarCatalogo(pedido, arteSku);

// ---------- preços importados no painel administrativo (/api/precos); sem ADP_API_PRECOS no build, nenhuma chamada ----------
buscarPrecos(dados.apiPrecos).then((lista) => {
  if (!aplicarPrecos(dados.produtos, lista)) return;
  mostrarPrecosNoCatalogo(porSku);
  document.dispatchEvent(new Event(EVENTO_PRECOS));
});

// ---------- revelações (palavra por palavra, naocodei #16, código próprio) ----------
document.querySelectorAll<HTMLElement>('.rv').forEach((el) => {
  let i = 0;
  el.querySelectorAll<HTMLElement>('.pal').forEach((p) => p.style.setProperty('--i', String(i++)));
  aoVer(el, () => el.classList.add('visto'));
});
document.querySelectorAll<HTMLElement>('.sobe').forEach((el) => aoVer(el, () => el.classList.add('visto'), 0.1));

// ---------- nav: link ativo, destaque deslizante, cor ----------
const nav = document.getElementById('nav')!;
const barra = document.getElementById('barra')!;
const secoes = [...document.querySelectorAll<HTMLElement>('main > section[id]')].filter((s) => document.querySelector(`[data-link="${s.id}"]`));
const escuras = ['destaques', 'por-dentro', 'cesta'];
const hl = nav.querySelector<HTMLElement>('.links .hl');
function navQuadro() {
  const vh = innerHeight;
  let ativa = secoes[0]?.id;
  for (const s of secoes) if (s.getBoundingClientRect().top < vh * 0.35) ativa = s.id;
  document.querySelectorAll<HTMLAnchorElement>('[data-link]').forEach((a) => a.setAttribute('aria-current', String(a.dataset.link === ativa)));
  const a = nav.querySelector<HTMLAnchorElement>(`.links [data-link="${ativa}"]`);
  if (a && hl) { hl.style.left = a.offsetLeft + 'px'; hl.style.width = a.offsetWidth + 'px'; }
  // seção sob a barra do topo
  let sob = '';
  for (const s of document.querySelectorAll<HTMLElement>('main > section[id], #rodape')) {
    const r = s.getBoundingClientRect();
    if (r.top <= 40 && r.bottom > 40) { sob = s.id; break; }
  }
  nav.classList.toggle('claro', !!sob && !escuras.includes(sob) && sob !== 'rodape');
  nav.classList.toggle('sobre-escuro', escuras.includes(sob) && sob !== 'destaques');
}
addEventListener('scroll', navQuadro, { passive: true });
addEventListener('resize', navQuadro);

// ---------- rolagem suave (desktop com mouse) ----------
let lenis: any = null;
if (!reduz && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  import('lenis').then(({ default: Lenis }) => {
    lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on('scroll', navQuadro);
    const raf = (t: number) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    if (document.body.classList.contains('locked')) lenis.stop();
  });
}
function rolar(y: number) {
  if (lenis) lenis.scrollTo(y); else scrollTo({ top: y, behavior: reduz ? 'auto' : 'smooth' });
}
document.querySelectorAll<HTMLAnchorElement>('a[href^="#"][data-link]').forEach((a) => a.addEventListener('click', (e) => {
  const alvo = document.querySelector(a.getAttribute('href')!);
  if (!alvo) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(alvo, { offset: 0 }); else alvo.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth' });
}));

// ---------- ficha do produto + pedido com vários itens ----------
const quero = document.getElementById('quero') as HTMLButtonElement;
let atual = destaques[0];
const porDentro = iniciarPorDentro({
  aoQuero: (r) => pedido.add(atual.sku, r, arte(atual)),
  rolar,
  atlas: dados.atlas,
  enfeites: dados.enfeites || [],
});
// a cesta (com o GSAP) carrega à parte, fora do pacote inicial
Promise.all([atlasP, import('./cesta')]).then(([, { iniciarCesta }]) => {
  iniciarCesta({
    produtos: dados.produtos, arte, pedido, whatsapp: dados.contato.whatsapp,
    inicial: (n) => { const i = destaques.indexOf(atual); return Array.from({ length: n }, (_, k) => destaques[(i + k) % destaques.length]); },
  });
});

// ---------- hero + intro ----------
const heroP = Promise.race([atlasP, new Promise((r) => setTimeout(r, 4000))])
  .then(() => import('./hero'))
  .then(({ iniciarHero }) => iniciarHero(destaques, (p) => {
    atual = p; quero.dataset.sku = p.sku;
    const i = destaques.indexOf(p);
    porDentro.produto(p, h ? h.arte(i) : arte(p), h ? h.verso(i) : arte(p));
  }, atlasImg));
let h: Awaited<typeof heroP> | null = null;
heroP.then((hh) => {
  h = hh;
  destaques.forEach((p, i) => { if (!p.foto || !atlasImg) heroArte.set(p.sku, hh.arte(i)); });
  porDentro.produto(atual, hh.arte(0), hh.verso(0));
  quero.addEventListener('click', () => pedido.add(hh.atual().sku, hh.rectCentro(), hh.arte(destaques.indexOf(hh.atual()))));
});

const intro = document.getElementById('intro')!;
let entrou = false;
async function entrar() {
  if (entrou) return; entrou = true;
  sessionStorage.setItem('adp-intro', '1');
  intro.classList.add('saindo');
  document.body.classList.remove('locked');
  lenis?.start();
  setTimeout(() => intro.classList.add('fim'), 750);
  nav.classList.add('in'); barra.classList.add('in');
  navQuadro();
  (await heroP).entrar();
}
const pular = new URLSearchParams(location.search).get('intro') === '0';
if (reduz || pular || sessionStorage.getItem('adp-intro')) {
  intro.classList.add('fim');
  entrar();
} else {
  document.body.classList.add('locked');
  requestAnimationFrame(() => intro.classList.add('on'));
  document.getElementById('pular')!.addEventListener('click', entrar);
  setTimeout(entrar, 1650);
  setTimeout(entrar, 4000); // trava de segurança
}
navQuadro();

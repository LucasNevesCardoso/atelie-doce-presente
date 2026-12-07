"""Capturas da prévia (390x844 e 1440x900 completas; outros tamanhos, hero + a ficha do produto) + checagens básicas.
Uso: python scripts/capturas.py [URL] [pasta-saida]
Sem URL, serve site/dist numa porta local."""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
url = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].startswith('http') else None
saida = sys.argv[2] if len(sys.argv) > 2 else os.path.join(SITE, 'capturas')
os.makedirs(saida, exist_ok=True)


class Quieto(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = None
if not url:
    h = functools.partial(Quieto, directory=os.path.join(SITE, 'dist'))
    srv = socketserver.TCPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/'

# posição dentro da ficha do produto (0..1 do trecho fixado)
ROLA_PD = '''(p) => { const s = document.getElementById('por-dentro'); const y = scrollY + s.getBoundingClientRect().top + p * (s.offsetHeight - innerHeight); scrollTo(0, y); }'''
ROLA_ID = '''([id, f]) => { const s = document.getElementById(id); scrollTo(0, scrollY + s.getBoundingClientRect().top - f * innerHeight); }'''

relatorio = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for nome, vp, dpr, fone in [('390x844', (390, 844), 2, True), ('1440x900', (1440, 900), 1, False), ('320x640', (320, 640), 2, True), ('844x390', (844, 390), 2, True), ('768x1024', (768, 1024), 1, True)]:
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, device_scale_factor=dpr, is_mobile=fone, has_touch=fone)
        pg = ctx.new_page()
        erros = []
        pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(url + '?intro=0', wait_until='networkidle')
        pg.wait_for_timeout(2600)
        info = pg.evaluate('''() => ({render: document.documentElement.dataset.render, sw: document.documentElement.scrollWidth, vw: innerWidth,
          titulo: document.getElementById('titulo').getAttribute('aria-label'), fontes: [...document.fonts].map(f => f.family + ':' + f.status),
          atlas: [...document.images].some(i => i.src.includes('fotos.webp')) || performance.getEntriesByType('resource').some(r => r.name.includes('fotos.webp'))})''')
        info['erros'] = erros
        relatorio[nome] = info
        foto = lambda n: pg.screenshot(path=os.path.join(saida, f'{nome}-{n}.png'))
        if nome in ('390x844', '1440x900'):
            foto('1-hero')
            pg.click('#proximo'); pg.wait_for_timeout(1300)
            foto('2-hero-troca')
            for n, q in [('3-por-dentro-1', 0.06), ('4-por-dentro-2-verso', 0.27), ('5-por-dentro-4-produto', 0.66), ('6-tempestade', 0.86)]:
                pg.evaluate(ROLA_PD, q); pg.wait_for_timeout(1900); foto(n)
            pg.evaluate(ROLA_ID, ['catalogo', -0.05]); pg.wait_for_timeout(500)
            pg.evaluate(ROLA_ID, ['catalogo', 0.1]); pg.wait_for_timeout(1500)
            foto('7-catalogo-pouso')
            info['live'] = pg.evaluate("(document.querySelector('.card.live')||{}).dataset?.sku || null")
            pg.evaluate(ROLA_ID, ['cesta', 0.02]); pg.wait_for_timeout(3400)
            foto('8-cesta')
            info['cesta_wa'] = pg.get_attribute('#cesta-wa', 'href')
            pg.click('#cesta-add'); pg.wait_for_timeout(1400)
            botoes = pg.query_selector_all('.card .mais')
            botoes[3].scroll_into_view_if_needed(); botoes[3].click(); pg.wait_for_timeout(1100)
            pg.click('[data-abrir-pedido] >> visible=true'); pg.wait_for_timeout(700)
            foto('9-pedido')
            info['wa'] = pg.get_attribute('#enviar', 'href')
        else:
            foto('hero')
            pg.evaluate(ROLA_PD, 0.27); pg.wait_for_timeout(1900); foto('por-dentro')
            pg.evaluate(ROLA_ID, ['cesta', 0.02]); pg.wait_for_timeout(2000); foto('cesta')
        info['sw2'] = pg.evaluate('document.documentElement.scrollWidth')
        ctx.close()
    b.close()
if srv: srv.shutdown()
print(json.dumps(relatorio, ensure_ascii=False, indent=1))

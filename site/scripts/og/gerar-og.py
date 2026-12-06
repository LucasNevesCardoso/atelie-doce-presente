"""Gera public/assets/marca/og-atelie-1200x630.jpg a partir de og-imagem.html (imagem de pré-visualização de link).

Uso (na pasta site/): python scripts/og/gerar-og.py   (Playwright com Chromium, como scripts/capturas.py)
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent.parent / 'public' / 'assets' / 'marca' / 'og-atelie-1200x630.jpg'

with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
    p.goto((AQUI / 'og-imagem.html').as_uri(), wait_until='networkidle')
    p.evaluate('document.fonts.ready')
    p.wait_for_timeout(300)
    p.screenshot(path=str(SAIDA), type='jpeg', quality=86, full_page=False)
    b.close()
print(f'{SAIDA} ({SAIDA.stat().st_size // 1024} KB)')

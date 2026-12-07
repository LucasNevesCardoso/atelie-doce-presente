# Como rodar e publicar

Pasta: `$OPERACAO/site/` · Node 22+ · `npm install` uma vez.

| Comando | O que faz |
|---|---|
| `npm run assets` | copia de `../conteudo/fotos/oficiais/` para `src/assets/` só as fotos do catálogo ativo e as texturas registradas em `fontes.md`, e gera `src/assets/FONTES.md`. Rode quando a temporada ou as fotos mudarem e faça commit do resultado |
| `npm run dev` | gera os dados e abre em http://localhost:4321 |
| `npm run build` | gera `src/data/site.json`, monta `dist/` e roda a trava de marca (`scripts/checar.mjs`: "oficial", "cacaushow" em domínio/@, "grátis", "sorteio", link encurtado, arquivo > 1 MB) |
| `..\.venv\Scripts\python scripts\capturas.py [URL]` | capturas 390×844, 1440×900, 320, 844×390, 768×1024 em `capturas/` + relatório (render, rolagem horizontal, fontes, erros) |

## Trocar dados

- **Produtos da temporada**: `dados/catalogo-<temporada>.csv` (sku igual ao de `../dados/precos-aprovados.csv`; `destaque` 1–5 = ordem no hero; `foto` = caminho a partir de `../conteudo/fotos/oficiais/`, só vale se estiver em `fontes.md`; depois rode `npm run assets`). O build lê as imagens de `src/assets/` e junta tudo num atlas só (`public/assets/gerado/fotos.webp`, gerado no build e fora do git) por causa do limite de arquivos da prévia.
- **Modo teste de fotos**: `ADP_FOTOS_TESTE=1 npm run build` aceita foto sem registro, mas a trava (`checar.mjs`) recusa publicar esse build.
- **Temporada ativa**: `dados/temporada.json` → `dados/temporadas/<id>.json` (textos, prazo, cor base). Tire `"prevista": true` quando for para produção.
- **Preço**: vem de `../dados/precos-aprovados.csv`, que o backend regrava a cada importação no painel administrativo (`PRECOS_CSV`). Vale a linha com `preco_venda` e `aprovado_por` preenchidos. `valido_ate` em branco = vale até a próxima importação (igual à API e à aba "Como preencher" da planilha); com data (`2026-12-31` ou `31/12/2026`), vale até o fim daquele dia. Sem preço válido ou com data passada, aparece "consulte". `preco_venda` aceita só número em reais, com até 2 casas (`89.90`, `89,90`, `1.299,90`); sinal, `R$`, expoente ou data que não existe (ex.: `2027-02-31`) deixam a linha de fora, e o build mostra um aviso.
- **WhatsApp**: `../dados/contato.md` (55 + DDD + número) ou, no build da Cloudflare, as variáveis `ADP_WHATSAPP`, `ADP_HORARIO` e `ADP_INSTAGRAM`. Vazio = o botão abre o WhatsApp para escolher o contato.
- **Publicação** (variáveis de build, lidas em `scripts/comum.mjs`):
  - `ADP_SITE_URL`: endereço público do site (`https://...`). Gera o canonical, o `og:url` e a imagem de pré-visualização de link. Vazio = essas tags não saem.
  - `ADP_INDEXAR=1`: só no build de produção. Sem ele o HTML sai com `noindex`. Exige `ADP_SITE_URL`, senão o build para.
  - `ADP_API_PRECOS`: endereço do servidor da API de preços, só a origem (ex.: `https://api.exemplo.com.br`), sem `/api/precos`: o site acrescenta esse caminho. Vazio = o site não chama a API e mostra "consulte".
  - Prévia no OpenBot: `ADP_SITE_URL=<endereço da prévia>`, sem `ADP_INDEXAR`.
  - `public/robots.txt` libera tudo e não lista nenhum caminho. Quem decide a indexação é o `noindex` acima: o robô precisa ler a página para vê-lo, e um `Disallow` revelaria o endereço que ele tenta esconder.

## Publicar

- Prévia: site do OpenBot (`dist/`, limite 20 arquivos / 2 MB / 1 MB por arquivo), com `openbot.replace_site`.
- Posts do Instagram aprovados: JPEGs em `public/assets/posts/<pasta-do-post>/`; saem junto na prévia (URL pública `/assets/posts/<pasta>/<arquivo>.jpg`) e na produção. Contam no limite de 20 arquivos / 2 MB da prévia. Sem `.md` dentro de `public/`.
- Produção: Cloudflare Pages (`dist/`), só depois da aprovação do responsável pela loja (domínio e conta).

## Onde ficam as imagens (nunca soltas)

| Pasta | O quê | No git |
|---|---|---|
| `src/assets/produtos/<temporada>/` | recortes das fotos dos produtos (cópia byte a byte) | sim |
| `src/assets/texturas/` | enfeites da animação (ilustrações próprias) | sim |
| `src/assets/FONTES.md` | origem de cada imagem acima | sim |
| `public/assets/marca/` | logo Cacau Show original (idêntico byte a byte, teste com sha256), favicon e imagem de pré-visualização de link do Ateliê (`og-atelie-1200x630.jpg`, arte própria gerada de `scripts/og/og-imagem.html` com `python scripts/og/gerar-og.py`) | sim |
| `public/assets/posts/<pasta-do-post>/` | JPEGs dos posts do Instagram (URL `/assets/posts/...`) | sim |
| `public/assets/gerado/` | atlas `fotos.webp` montado no build | não |

O teste `tests/assets.test.ts` reprova imagem fora dessas pastas ou sem registro.

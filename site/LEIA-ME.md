# Como rodar e publicar

Pasta: `$OPERACAO/site/` · Node 22+ · `npm install` uma vez.

| Comando | O que faz |
|---|---|
| `npm run dev` | gera os dados e abre em http://localhost:4321 |
| `npm run build` | gera `src/data/site.json`, monta `dist/` e roda a trava de marca (`scripts/checar.mjs`: "oficial", "cacaushow" em domínio/@, "grátis", "sorteio", link encurtado, arquivo > 1 MB) |
| `..\.venv\Scripts\python scripts\capturas.py [URL]` | capturas 390×844, 1440×900, 320, 844×390, 768×1024 em `capturas/` + relatório (render, rolagem horizontal, fontes, erros) |

## Trocar dados

- **Produtos da temporada**: `dados/catalogo-<temporada>.csv` (sku igual ao de `../dados/precos-aprovados.csv`; `destaque` 1–5 = ordem no hero; `foto` = nome do arquivo em `../conteudo/fotos/oficiais/`, só vale se estiver em `fontes.md`). O build junta todas as fotos e as texturas num atlas só (`public/img/fotos.webp`) por causa do limite de arquivos da prévia.
- **Modo teste de fotos**: `ADP_FOTOS_TESTE=1 npm run build` aceita foto sem registro, mas a trava (`checar.mjs`) recusa publicar esse build.
- **Temporada ativa**: `dados/temporada.json` → `dados/temporadas/<id>.json` (textos, prazo, cor base). Tire `"prevista": true` quando for para produção.
- **Preço**: só `../dados/precos-aprovados.csv` com `valido_ate` vigente e `aprovado_por` preenchido; senão aparece "consulte".
- **WhatsApp**: `../dados/contato.md` (55 + DDD + número). Vazio = o botão abre o WhatsApp para escolher o contato.

## Publicar

- Prévia: site do OpenBot (`dist/`, limite 20 arquivos / 2 MB / 1 MB por arquivo), com `openbot.replace_site`.
- Posts do Instagram aprovados: JPEGs em `public/posts/<pasta-do-post>/`; saem junto na prévia (URL pública `/posts/<pasta>/<arquivo>.jpg`) e na produção. Contam no limite de 20 arquivos / 2 MB da prévia. Sem `.md` dentro de `public/`.
- Produção: Cloudflare Pages (`dist/`), só depois da aprovação do responsável pela loja (domínio e conta).

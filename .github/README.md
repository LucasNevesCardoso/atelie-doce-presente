# Ateliê Doce Presente · site-catálogo

Site-catálogo de uma revendedora autorizada de chocolates. Pedidos saem pelo WhatsApp: não há checkout nem conta de cliente.

| Pasta | O que é |
|---|---|
| [`site/`](../site) | site público (Astro + TypeScript, Three.js, GSAP/Lenis) |
| [`backend/`](../backend) | API de preços e painel administrativo (Node + TypeScript, Supabase) |
| [`painel/`](../painel) | front-end do painel, servido só em `/master` |

## Preços

O administrador entra em `/master` (usuário e senha) e importa a planilha padrão de preços (`.xlsx`). Cada produto é identificado pelo código.

- Se o preço baixou, o site mostra o preço antigo riscado, o novo em destaque e o % de desconto.
- Se o preço subiu, o site só troca o valor.
- Antes de gravar, o painel mostra uma prévia. A importação é tudo ou nada.

Detalhes em [`backend/LEIA-ME.md`](../backend/LEIA-ME.md).

## Rodar

```sh
cd painel && npm install && npm run build
cd ../backend && npm install && cp .env.example .env   # preencha o .env
npm start                                               # http://127.0.0.1:8787/master
npm test
```

Credenciais (senha do painel e chave do banco) ficam só no `.env`, que nunca entra no repositório.

O site roda só com o que está aqui: `cd site && npm install && npm run build`. As imagens ficam em `site/src/assets/` e `site/public/assets/` (veja `site/LEIA-ME.md`). O WhatsApp de contato vem de `ADP_WHATSAPP` no build.

## Marca

Os produtos, as fotos e o logo pertencem aos seus donos e são usados com autorização de revenda. Veja [`site/CREDITOS.md`](../site/CREDITOS.md). O código não concede nenhum direito sobre a marca.

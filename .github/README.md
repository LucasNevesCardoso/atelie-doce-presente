# Ateliê Doce Presente · site-catálogo

Site-catálogo de uma revendedora autorizada de chocolates. Pedidos saem pelo WhatsApp: não há checkout nem conta de cliente.

| Pasta | O que é |
|---|---|
| [`site/`](../site) | site público (Astro + TypeScript, Three.js, GSAP/Lenis) |
| [`backend/`](../backend) | API de preços e painel administrativo (Node + TypeScript, Supabase) |
| [`painel/`](../painel) | front-end do painel administrativo, servido só no endereço secreto de `PAINEL_ROTA` |

## Preços

O administrador entra no painel administrativo (usuário e senha, num endereço secreto definido no `.env`) e importa a planilha padrão de preços (`.xlsx`). Cada produto é identificado pelo código.

- Se o preço baixou, o site mostra o preço antigo riscado, o novo em destaque e o % de desconto.
- Se o preço subiu, o site só troca o valor.
- Antes de gravar, o painel mostra uma prévia. A importação é tudo ou nada.

Detalhes em [`backend/LEIA-ME.md`](../backend/LEIA-ME.md).

## Rodar

```sh
cd painel && npm install && npm run build
cd ../backend && npm install && cp .env.example .env   # preencha o .env
npm start
npm test
```

O endereço do painel administrativo é definido em `PAINEL_ROTA` no `backend/.env`; sem ele (ou com um valor curto ou óbvio) o servidor não sobe. Gere um valor aleatório com:

```sh
node -e "console.log('/'+require('crypto').randomBytes(24).toString('base64url'))"
```

e grave a saída em `PAINEL_ROTA=` no `.env`, sem copiá-la para nenhum outro lugar. Se o servidor recusar o valor (raro: por exemplo, quando ele começa com `api` ou não tem dígito), gere outro. O painel abre no endereço do servidor seguido desse valor e de `/`.

Credenciais (senha e endereço do painel, chave do banco) ficam só no `.env`, que nunca entra no repositório.

O site roda só com o que está aqui: `cd site && npm install && npm run build`. As imagens ficam em `site/src/assets/` e `site/public/assets/` (veja `site/LEIA-ME.md`). O WhatsApp de contato vem de `ADP_WHATSAPP` no build.

## Marca

Os produtos, as fotos e o logo pertencem aos seus donos e são usados com autorização de revenda. Veja [`site/CREDITOS.md`](../site/CREDITOS.md). O código não concede nenhum direito sobre a marca.

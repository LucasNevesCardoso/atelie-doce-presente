# Backend — preços e painel `/master`

API de preços do site e painel de administrador do Ateliê Doce Presente.
O painel existe só na rota `/master` (login e senha). O site não tem perfil nem cadastro.

## Rodar

```powershell
cd backend
copy .env.example .env   # troque ADMIN_SENHA (12+ caracteres) e o banco
cd ..\painel; npm install; npm run build   # gera painel/dist
cd ..\backend; npm install; npm start
```

- Painel: http://127.0.0.1:8787/master
- Preços públicos (o site lê): http://127.0.0.1:8787/api/precos

O usuário e a senha ficam só no `backend/.env`, que o `.gitignore` deixa fora do git.

## Pastas

| Pasta | O que tem |
|---|---|
| `src/dominio` | regras puras: dinheiro, regra de preço, validade |
| `src/aplicacao` | casos de uso (login, importação, planilha padrão) e as portas |
| `src/infra` | Supabase, SQLite, catálogo CSV, senhas e tokens |
| `src/http` | servidor, rotas `/master/api/*` e `/api/precos`, arquivos estáticos |
| `src/compartilhado` | leitores de CSV, ZIP e XLSX, sem dependências externas |
| `supabase/migrations` | esquema do banco de produção (tabelas, RLS e funções) |
| `tests` | testes de unidade e de integração (`npm test`) |
| `../painel` | front-end do painel, separado do backend |

## Regra de preço

| Na importação | O que o site mostra |
|---|---|
| produto sem preço antes | o preço novo |
| preço **baixou** | o preço antigo riscado, o novo em destaque e o % de desconto |
| preço **subiu** | só o preço novo, sem risco |
| preço igual | nada muda (o desconto que já existia continua) |
| preço em branco na planilha | mantém o preço atual |
| passou de `valido_ate` | o produto volta para "consulte" |

A importação é tudo ou nada. Se uma linha tiver erro, nada é gravado. O painel mostra uma prévia e só grava quando alguém confirma.

## Planilha padrão

- No painel: aba **Importar**, link **Baixe a planilha padrão**. Pelo terminal: `npm run modelo` grava o arquivo em `../dados/precos-modelo.xlsx`.
- Colunas: `codigo`, `produto`, `peso`, `preco_venda` e `valido_ate`. Só as duas últimas são editáveis (amarelas). As outras ficam travadas.
- O produto é validado pelo **código**, que é o código do catálogo do site (`sku` em `CATALOGO_CSV`). A importação recusa:
  - código vazio;
  - código repetido;
  - código que não está no catálogo;
  - código cujo nome na linha é de outro produto.
- A planilha também aceita CSV com as mesmas colunas, separado por `;`.

## Banco (Supabase, plano gratuito)

1. Aplique `supabase/migrations/20261205120000_precos_e_painel.sql` no projeto.
2. No `.env`, preencha:
   - `BANCO=supabase`;
   - `SUPABASE_URL`;
   - `SUPABASE_CHAVE_SECRETA` (Project Settings › API Keys › secret).
3. A chave secreta fica só no servidor. As tabelas têm RLS e não têm acesso público. O site lê os preços pela API deste backend.

Com `BANCO=sqlite`, o backend usa um arquivo local em `dados/`. Serve para testes e uso offline.

## Segurança

- **Login:** a senha é guardada com scrypt. O cookie é HttpOnly, SameSite=Strict e vale só em `/master`. O banco guarda apenas o hash do token.
- **Captcha no login (Cloudflare Turnstile, gratuito):**
  - O servidor confere cada resposta no Cloudflare antes de olhar a senha. Sem captcha válido o servidor responde 400, mesmo com a senha certa.
  - Cada resposta vale uma única tentativa. Se o Cloudflare não responder, o login é recusado.
  - Chaves no `.env`: `TURNSTILE_CHAVE_SITE` (pública) e `TURNSTILE_CHAVE_SECRETA`. Crie as duas em Cloudflare › Turnstile › Add widget, com o domínio do site.
  - As chaves de teste do `.env.example` aprovam sempre: servem só para uso local.
  - Com `COOKIE_SEGURO=true` (produção), o servidor não inicia sem captcha nem com as chaves de teste.
- **Tentativas de login:** no máximo 5 a cada 15 minutos por IP, contando também as que chegam em paralelo.
  - Atrás de um proxy (Cloudflare, Nginx), todos chegam com o IP do proxy e dividem o mesmo limite.
  - Nesse caso, coloque o limite também no proxy.
- **Importação:** a confirmação só grava o que a prévia mostrou. Se algum preço mudou desde a prévia, o painel recusa (HTTP 409) e gera uma prévia nova.
- **Planilha enviada:**
  - o leitor de `.xlsx` é linear, sem regex que volta atrás;
  - limites de 5 MB descompactados, 10 mil linhas e 100 colunas.
- **Produção:**
  - `COOKIE_SEGURO=true` (exige HTTPS);
  - um `ADMIN_USUARIO` que não seja `admin`;
  - senha longa e aleatória.

## Testes

```powershell
npm run typecheck; npm test
```

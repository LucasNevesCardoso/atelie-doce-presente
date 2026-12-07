# Backend — preços e painel administrativo

API de preços do site e painel de administrador do Ateliê Doce Presente.
O painel administrativo (login e senha) existe só no endereço secreto definido em `PAINEL_ROTA`, no `backend/.env`. Qualquer outro endereço responde 404, como uma página que não existe. O site não tem perfil nem cadastro e nunca aponta para o painel.

## Rodar

```powershell
cd backend
copy .env.example .env   # troque ADMIN_SENHA (12+ caracteres), PAINEL_ROTA e o banco
cd ..\painel; npm install; npm run build   # gera painel/dist
cd ..\backend; npm install; npm start
```

- Painel: `http://127.0.0.1:8787` seguido do valor de `PAINEL_ROTA` e de uma barra (o servidor não mostra o endereço no terminal)
- Preços públicos (o site lê): http://127.0.0.1:8787/api/precos

O usuário e a senha ficam só no `backend/.env`, que o `.gitignore` deixa fora do git.

## Pastas

| Pasta | O que tem |
|---|---|
| `src/dominio` | regras puras: dinheiro, regra de preço, validade |
| `src/aplicacao` | casos de uso (login, importação, planilha padrão) e as portas |
| `src/infra` | Supabase, SQLite, catálogo CSV, senhas e tokens |
| `src/http` | servidor, API do painel, `/api/precos` e arquivos estáticos |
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

## Cópia dos preços para o site (`PRECOS_CSV`)

- O banco é a fonte dos preços. Com `PRECOS_CSV` preenchido no `.env` local (ex.: `../dados/precos-aprovados.csv`), cada importação confirmada também regrava esse arquivo com os preços vigentes, os mesmos de `/api/precos`.
- Formato de `precos-aprovados.csv`: UTF-8 sem BOM, separado por vírgula, colunas `sku,produto,peso,preco_venda,valido_ate,aprovado_por`.
  - `preco_venda` usa ponto decimal (`89.90`).
  - `valido_ate` fica vazio quando o preço vale até a próxima importação.
  - `aprovado_por` = usuário do painel que fez a importação daquele preço + a data dela (`admin 2026-12-05`).
- A gravação é atômica: um arquivo temporário na mesma pasta, depois a troca. O arquivo nunca fica pela metade. Se o arquivo estiver aberto em outro programa (ex.: Excel no Windows), a troca é tentada de novo por cerca de 1 segundo.
- Se a gravação falhar, a importação continua valendo. O painel mostra um aviso e o erro vai para o log do servidor.
- Sem `PRECOS_CSV`, nada é gravado fora do banco. O arquivo fica fora do git.

## Banco (Supabase, plano gratuito)

1. Aplique `supabase/migrations/20261205120000_precos_e_painel.sql` no projeto.
2. No `.env`, preencha:
   - `BANCO=supabase`;
   - `SUPABASE_URL`;
   - `SUPABASE_CHAVE_SECRETA` (Project Settings › API Keys › secret).
3. A chave secreta fica só no servidor. As tabelas têm RLS e não têm acesso público. O site lê os preços pela API deste backend.

Com `BANCO=sqlite`, o backend usa um arquivo local em `dados/`. Serve para testes e uso offline.

## Segurança

- **Endereço do painel (`PAINEL_ROTA`):**
  - Obrigatório: o servidor não inicia sem ele ou com um valor fraco. Regras: começa com `/`, depois só letras, números, `-` e `_`, com 24+ caracteres, maiúsculas, minúsculas e números. Não pode começar por nomes óbvios de painel (como `admin`) nem por `api`.
  - Gere com `node -e "console.log('/'+require('crypto').randomBytes(24).toString('base64url'))"` e cole no `.env`. Se o servidor recusar o valor (raro), gere outro.
  - O valor nunca entra no repositório, em log, doc, `robots.txt`, issue ou PR. Para trocar, mude o `.env` e reinicie o servidor: o endereço antigo passa a dar 404 e as sessões abertas param de valer, porque o cookie é preso ao endereço.
  - As respostas do painel saem com `Referrer-Policy: no-referrer` (o endereço não vai no Referer, nem para o captcha) e `X-Robots-Tag: noindex`.
- **Login:** a senha é guardada com scrypt. O cookie é HttpOnly, SameSite=Strict e vale só no endereço do painel. O banco guarda apenas o hash do token.
- **Captcha no login (Cloudflare Turnstile, gratuito):**
  - O servidor confere cada resposta no Cloudflare antes de olhar a senha. Sem captcha válido o servidor responde 400, mesmo com a senha certa.
  - Cada resposta vale uma única tentativa. Se o Cloudflare não responder, o login é recusado.
  - Chaves no `.env`: `TURNSTILE_CHAVE_SITE` (pública) e `TURNSTILE_CHAVE_SECRETA`. Crie as duas em Cloudflare › Turnstile › Add widget, com o domínio do site.
  - As chaves de teste do `.env.example` aprovam sempre: servem só para uso local.
  - Com `COOKIE_SEGURO=true` (produção), o servidor não inicia sem captcha nem com as chaves de teste.
- **Tentativas de login:** no máximo 5 a cada 15 minutos por IP, contando também as que chegam em paralelo. Em IPv6, a conta é por rede /64: trocar o fim do endereço não zera o limite.
  - **Atrás da Cloudflare**, use `PROXY_CONFIAVEL=cloudflare`. O servidor passa a usar o IP do cliente que a Cloudflare manda em `CF-Connecting-IP`, e assim um cliente não tranca o outro. O cabeçalho só vale quando a conexão vem de uma faixa publicada pela Cloudflare (lista em `src/http/ip-cliente.ts`) ou do próprio computador (Cloudflare Tunnel). Se a Cloudflare mudar as faixas, atualize a lista.
    - Nesse modo, toda conexão do próprio computador conta como Tunnel. Não ponha outro proxy local (Nginx etc.) na frente do servidor junto com o Tunnel: quem passasse por esse proxy poderia escolher o próprio IP pelo cabeçalho.
  - **Sem esse modo** (padrão), `CF-Connecting-IP` é ignorado, porque qualquer um poderia inventá-lo. Atrás de outro proxy (Nginx etc.), todos chegam com o IP do proxy e dividem o mesmo limite.
  - **Feche a origem:** o servidor só deve aceitar conexões da Cloudflare (Tunnel, ou firewall liberando só as faixas dela). Senão, quem acha o IP do servidor pula o WAF.
  - **Regra de taxa no WAF** (Cloudflare › Security › WAF › Rate limiting rules), como segunda trava:
    - expressão: `(http.request.method eq "POST" and http.request.uri.path eq "<PAINEL_ROTA>/api/sessao")`. Troque `<PAINEL_ROTA>` pelo valor do `.env` só no painel da Cloudflare, nunca neste repositório;
    - contar por IP; ação: bloquear;
    - limite: poucas requisições por período (ex.: 5). Use o maior período e o maior tempo de bloqueio que o seu plano permitir; o plano gratuito tem opções limitadas, que aparecem na própria tela.
- **Importação:** a confirmação só grava o que a prévia mostrou. Se algum preço mudou desde a prévia, o painel recusa (HTTP 409) e gera uma prévia nova.
- **Planilha enviada:**
  - o leitor de `.xlsx` é linear, sem regex que volta atrás;
  - limites: até 2.000 linhas de produtos por importação (`MAXIMO_LINHAS`), 100 colunas e 5 MB descompactados.
- **Produção:**
  - `COOKIE_SEGURO=true` (exige HTTPS);
  - um `ADMIN_USUARIO` que não seja `admin`;
  - senha longa e aleatória.

## Testes

```powershell
npm run typecheck; npm test
```

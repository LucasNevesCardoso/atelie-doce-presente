# Créditos e licenças

Conferido em 05/12/2026.

## Bibliotecas (npm)

| Pacote | Versão | Licença | Onde |
|---|---|---|---|
| astro | 7.4 | MIT | build do site estático |
| three | 0.187 | MIT | caixas 3D do hero (`src/scripts/hero-gl.ts`), carregado sob demanda |
| lenis | 1.3 | MIT | rolagem suave no desktop com mouse |
| sharp | 0.35 (dev) | Apache-2.0 | monta o atlas public/assets/gerado/fotos.webp no build |
| gsap | 3.15 | Standard "no charge" license (GreenSock) | animações da cesta (`src/scripts/cesta.ts`), carregado à parte |

Seção fixada, flip, tempestade e caixa viajante são código próprio (motion.ts, pordentro.ts, hero.ts).

## Fontes (OFL 1.1, cópias das licenças em `licencas/fontes/`)

Fraunces (títulos; subset latin, SOFT 100, opsz 144), Outfit 400/700 (texto), Instrument Serif Italic (logo dp, acentos). Convertidas para WOFF2 com fontTools; nenhum glifo alterado.

## Marca

- Logo Cacau Show: `public/assets/marca/logo-cacau-show-claro.svg` = cópia byte a byte de `conteudo/marca-oficial/logo-original-site.svg` (origem e data em `conteudo/marca-oficial/LEIA-ME.md`). Sem alteração, só sobre fundo escuro.
- Selo "dp" e assinatura: identidade própria do Ateliê Doce Presente (`conteudo/identidade-proposta/`).
- Nomes e pesos dos produtos da prévia: vitrine de Natal do site da marca, captura de 05/12/2026 (`conteudo/referencias-visuais/cacaushow-site-natal-2026.png`). Lista de exemplo até a revendedora confirmar.

## Referências de motion

- **Spec de motion (Sudly)**: usei só tempos, curvas e coreografia (slots do arco, 650 ms + 160 ms/slot, `cubic-bezier(.25,.75,.2,1)`, revelação em círculo de 420 ms, letra a letra 300/620 ms, voo de 900 ms). Nenhum asset, URL, texto, marca ou fonte da Sudly.
- **naocodei.com/free-code**: a página **não declara licença** e os arquivos-fonte citados (`source/animacoes-js.js`) não estão publicados (404). Por isso **nenhum código foi copiado**; reescrevi do zero as ideias de: #16 revelar palavra por palavra, #21 filtro de galeria (FLIP), #12 luz que segue o mouse. Planejados para depois: #18 odômetro, #19 contador regressivo (só com prazo confirmado).

## Fotos e textos de produto

- Fotos: recortes das fotos oficiais da página de cada produto no site da marca, registradas em `conteudo/fotos/oficiais/fontes.md` e copiadas com o registro para `src/assets/` (`src/assets/FONTES.md`; o build só usa foto registrada). Recorte de fundo pelo Criador Cacau, sem alterar a embalagem. Resolução nativa 490–1000 px.
- Nomes, pesos e descrições: copiados da mesma página (`conteudo/fotos/oficiais/produtos.csv`), sem texto inventado. Ingredientes e alergênicos: "consulte o rótulo".
- Texturas da tempestade (amêndoa, avelã, raspas, estrelas): desenho vetorial próprio do Criador Cacau; não são IA e não representam produto.

## Arte de reserva

A caixa desenhada em código (presente genérico com etiqueta do ateliê) só aparece se faltar foto registrada. Não imita embalagem da marca e não é imagem de IA.
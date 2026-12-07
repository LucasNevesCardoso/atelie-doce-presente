// Estado compartilhado entre a ficha do produto (gira a caixa) e o hero (desenha a caixa viajante).
export const palco = {
  ry: 0, // giro em Y (graus), acumulado
  rz: 0, // inclinação durante o flip
  bob: 0, // flutuação (px)
  s: 1, // escala (pulso da tempestade)
};

// Card do catálogo: inclinação e "poke" lidos pela caixa viajante.
export const cardEstado = new WeakMap<HTMLElement, { tx: number; ty: number; poke: number }>();

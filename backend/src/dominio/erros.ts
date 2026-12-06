/** Dado de entrada inválido (planilha, formulário). Vira HTTP 400. */
export class ErroValidacao extends Error {
  override name = 'ErroValidacao';
}

/** Login ou sessão inválidos. Vira HTTP 401. */
export class ErroNaoAutenticado extends Error {
  override name = 'ErroNaoAutenticado';
}

/** Os preços mudaram entre a prévia e a gravação (outra importação no meio). Vira HTTP 409. */
export class ErroConcorrencia extends Error {
  override name = 'ErroConcorrencia';
  constructor() {
    super('Os preços mudaram desde a prévia. Gere a prévia de novo antes de importar.');
  }
}

/** Muitas tentativas de login seguidas. Vira HTTP 429. */
export class ErroMuitasTentativas extends Error {
  override name = 'ErroMuitasTentativas';
  readonly segundosParaTentar: number;
  constructor(segundosParaTentar: number) {
    super('Muitas tentativas. Espere alguns minutos e tente de novo.');
    this.segundosParaTentar = segundosParaTentar;
  }
}

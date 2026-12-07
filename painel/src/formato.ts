// Funções puras de exibição. Sem DOM: testadas no Node.
import type { LinhaAnalisada, Resumo, Variacao } from './tipos.ts';

const FUSO_LOJA = 'America/Sao_Paulo';

/** 129990 → "R$ 1.299,90" */
export function reais(centavos: number): string {
  const inteiro = Math.floor(centavos / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${inteiro},${String(centavos % 100).padStart(2, '0')}`;
}

/** "2026-12-31" → "31/12/2026"; null → "sem validade" */
export function dataCurta(iso: string | null): string {
  if (!iso) return 'sem validade';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Data e hora no fuso da loja: "05/12/2026 14:30" */
export function dataHora(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_LOJA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).formatToParts(data);
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${parte('day')}/${parte('month')}/${parte('year')} ${parte('hour')}:${parte('minute')}`;
}

export interface Rotulo {
  readonly texto: string;
  readonly classe: string;
}

const ROTULOS: Record<Variacao, Rotulo> = {
  novo: { texto: 'Novo', classe: 'tag-novo' },
  baixa: { texto: 'Baixou', classe: 'tag-baixa' },
  alta: { texto: 'Subiu', classe: 'tag-alta' },
  igual: { texto: 'Igual', classe: 'tag-igual' },
};

export function rotuloDaLinha(linha: Pick<LinhaAnalisada, 'variacao' | 'erros' | 'ignorada'>): Rotulo {
  if (linha.erros.length > 0) return { texto: 'Erro', classe: 'tag-erro' };
  if (linha.ignorada || !linha.variacao) return { texto: 'Mantido', classe: 'tag-igual' };
  return ROTULOS[linha.variacao];
}

/** Como o preço vai aparecer no site: riscado + novo quando baixou. */
export interface PrecoExibido {
  readonly riscado: string | null;
  readonly atual: string;
  readonly desconto: string | null;
}

export function precoExibido(atualCentavos: number, anteriorCentavos: number | null, descontoPct: number): PrecoExibido {
  const temDesconto = anteriorCentavos !== null && anteriorCentavos > atualCentavos;
  return {
    riscado: temDesconto ? reais(anteriorCentavos) : null,
    atual: reais(atualCentavos),
    desconto: temDesconto && descontoPct > 0 ? `−${descontoPct}%` : null,
  };
}

export function textoDoResumo(r: Resumo): string {
  const partes = [
    `${r.total} linha(s)`,
    r.novos && `${r.novos} novo(s)`,
    r.baixas && `${r.baixas} com desconto`,
    r.altas && `${r.altas} subiram`,
    r.iguais && `${r.iguais} sem mudança`,
    r.ignoradas && `${r.ignoradas} em branco (mantidos)`,
    r.comErro && `${r.comErro} com erro`,
  ];
  return partes.filter(Boolean).join(' · ');
}

export interface AvisoNaTela {
  readonly texto: string;
  readonly tipo: 'ok' | 'erro';
}

/** Mensagens depois de importar: a confirmação e, se a cópia em CSV para o site falhou, o aviso do servidor. */
export function avisosDaImportacao(r: { readonly resumo: Resumo; readonly avisoEspelho?: string }): AvisoNaTela[] {
  const avisos: AvisoNaTela[] = [{ texto: `Preços importados: ${textoDoResumo(r.resumo)}.`, tipo: 'ok' }];
  if (r.avisoEspelho) avisos.push({ texto: r.avisoEspelho, tipo: 'erro' });
  return avisos;
}

/** Há algo para gravar? (planilha sem erro e com pelo menos um preço preenchido) */
export function temOQueImportar(r: Resumo, valida: boolean): boolean {
  return valida && r.novos + r.baixas + r.altas + r.iguais > 0;
}

/** Bytes do arquivo → base64 (em blocos, para não estourar a pilha com arquivos grandes). */
export function paraBase64(bytes: Uint8Array): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

export const TAMANHO_MAXIMO_PLANILHA = 1024 * 1024;
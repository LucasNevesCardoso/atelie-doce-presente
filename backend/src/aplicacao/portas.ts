// Contratos que a camada de aplicação usa. As implementações ficam em src/infra/
// (Supabase em produção; SQLite em memória nos testes e no modo offline).
import type { PrecoAtualizado, PrecoVigente } from '../dominio/regra-preco.ts';
import type { DataIso } from '../dominio/validade.ts';

export interface Relogio {
  agora(): Date;
}

export interface ProdutoCatalogo {
  readonly sku: string;
  readonly nome: string;
  readonly peso: string;
}

/** Lista de produtos da temporada, usada para barrar SKU digitado errado. */
export interface Catalogo {
  readonly ativo: boolean;
  buscar(sku: string): ProdutoCatalogo | null;
  todos(): readonly ProdutoCatalogo[];
}

export interface Administrador {
  readonly id: number;
  readonly usuario: string;
}

export interface AdministradorComSenha extends Administrador {
  readonly senhaHash: string;
}

export interface RepositorioAdministradores {
  /** `usuario` chega sempre normalizado (minúsculo, sem espaços nas pontas). */
  buscarPorUsuario(usuario: string): Promise<AdministradorComSenha | null>;
  criar(usuario: string, senhaHash: string, agora: Date): Promise<Administrador>;
  trocarSenha(id: number, senhaHash: string): Promise<void>;
  registrarEntrada(id: number, agora: Date): Promise<void>;
}

export interface NovaSessao {
  readonly tokenHash: string;
  readonly administradorId: number;
  readonly criadaEm: Date;
  readonly expiraEm: Date;
}

export interface RepositorioSessoes {
  criar(sessao: NovaSessao): Promise<void>;
  buscarAdministrador(tokenHash: string, agora: Date): Promise<Administrador | null>;
  remover(tokenHash: string): Promise<void>;
  removerDoAdministrador(administradorId: number): Promise<void>;
  removerExpiradas(agora: Date): Promise<number>;
}

export interface Senhas {
  gerarHash(senha: string): Promise<string>;
  conferir(senha: string, hash: string): Promise<boolean>;
}

export interface Tokens {
  gerar(): string;
  hash(token: string): string;
}

/** Captcha: confere com o provedor se a resposta do navegador veio de uma pessoa. */
export interface VerificadorHumano {
  verificar(resposta: string, ip: string): Promise<boolean>;
}

export interface PrecoNoPainel {
  readonly sku: string;
  readonly nome: string;
  readonly peso: string;
  readonly precoCentavos: number;
  readonly precoAnteriorCentavos: number | null;
  readonly validoAte: DataIso | null;
  readonly atualizadoEm: string;
}

/** Uma linha pronta para gravar, com o preço que estava no banco quando a análise foi feita. */
export interface NovoPrecoProduto {
  readonly sku: string;
  readonly nome: string;
  readonly peso: string;
  readonly preco: PrecoAtualizado;
  readonly validoAte: DataIso | null;
  readonly precoEsperadoCentavos: number | null;
}

export interface ResumoImportacao {
  readonly total: number;
  readonly novos: number;
  readonly baixas: number;
  readonly altas: number;
  readonly iguais: number;
  /** Linhas com preço em branco: o preço atual continua. */
  readonly ignoradas: number;
  readonly comErro: number;
}

export interface NovaImportacao {
  readonly administradorId: number;
  readonly arquivoNome: string;
  readonly arquivoSha256: string;
  readonly resumo: ResumoImportacao;
  readonly criadaEm: Date;
}

/** Preço atual com a importação que o gravou (pela chave importacao_id) e quem a fez. */
export interface PrecoAprovado extends PrecoNoPainel {
  readonly importacaoId: number;
  /** Usuário do painel que fez a importação. */
  readonly aprovadoPor: string;
  /** Instante da importação (criada_em). */
  readonly aprovadoEm: string;
}

export interface ImportacaoRegistrada {
  readonly id: number;
  readonly usuario: string;
  readonly arquivoNome: string;
  readonly resumo: ResumoImportacao;
  readonly criadaEm: string;
}

export interface PrecoGravado extends PrecoVigente {
  readonly validoAte: DataIso | null;
}

export interface RepositorioPrecos {
  /** Preço gravado hoje de cada SKU (vencido ou não). SKU sem preço fica fora do mapa. */
  buscarAtuais(skus: readonly string[]): Promise<Map<string, PrecoGravado>>;
  listar(): Promise<PrecoNoPainel[]>;
  /**
   * Grava a importação inteira numa transação: tudo ou nada.
   * Falha com ErroConcorrencia se algum preço mudou depois da análise.
   */
  gravarImportacao(importacao: NovaImportacao, linhas: readonly NovoPrecoProduto[]): Promise<number>;
  listarImportacoes(limite: number): Promise<ImportacaoRegistrada[]>;
  /** Preços atuais com a importação e o usuário que os gravaram (para o espelho em CSV). */
  listarAprovados(): Promise<PrecoAprovado[]>;
}

/** Uma linha de precos-aprovados.csv: preço vigente com quem aprovou. */
export interface LinhaEspelhoPreco {
  readonly sku: string;
  readonly produto: string;
  readonly peso: string;
  readonly precoCentavos: number;
  readonly validoAte: DataIso | null;
  /** Usuário do painel + data da importação, ex.: "admin 2026-12-05". */
  readonly aprovadoPor: string;
}

/** Cópia dos preços vigentes para o build do site (PRECOS_CSV). O banco continua sendo a fonte. */
export interface EspelhoPrecos {
  /** Troca o arquivo inteiro de uma vez; falha sem deixar arquivo pela metade. */
  gravar(linhas: readonly LinhaEspelhoPreco[]): Promise<void>;
}

/** Tudo que a aplicação precisa do banco. */
export interface Repositorios {
  readonly administradores: RepositorioAdministradores;
  readonly sessoes: RepositorioSessoes;
  readonly precos: RepositorioPrecos;
  fechar(): Promise<void>;
}

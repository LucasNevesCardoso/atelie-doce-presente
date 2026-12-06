import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PASTA_MIGRACOES = join(dirname(fileURLToPath(import.meta.url)), 'migracoes');

/** Abre (ou cria) o SQLite, liga as chaves estrangeiras e aplica as migrações pendentes. */
export function abrirSqlite(caminho: string): DatabaseSync {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const db = new DatabaseSync(caminho);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (caminho !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  aplicarMigracoes(db);
  return db;
}

/** Roda `trabalho` numa transação: grava tudo ou desfaz tudo. */
export function emTransacao<T>(db: DatabaseSync, trabalho: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultado = trabalho();
    db.exec('COMMIT');
    return resultado;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

function aplicarMigracoes(db: DatabaseSync): void {
  db.exec('CREATE TABLE IF NOT EXISTS migracoes (nome TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL)');
  const aplicadas = new Set(db.prepare('SELECT nome FROM migracoes').all().map((l) => String(l.nome)));
  const pendentes = readdirSync(PASTA_MIGRACOES).filter((f) => f.endsWith('.sql') && !aplicadas.has(f)).sort();

  for (const nome of pendentes) {
    try {
      emTransacao(db, () => {
        db.exec(readFileSync(join(PASTA_MIGRACOES, nome), 'utf8'));
        db.prepare('INSERT INTO migracoes (nome, aplicada_em) VALUES (?, ?)').run(nome, new Date().toISOString());
      });
    } catch (erro) {
      throw new Error(`Falha na migração ${nome}: ${(erro as Error).message}`);
    }
  }
}

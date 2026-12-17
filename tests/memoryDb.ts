import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../src/data/db.ts';

/** The same contract as the desktop backend, on an in-memory SQLite. */
export function memoryDb(): Db {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  return {
    async all<T>(sql: string, params: (string | number | null)[] = []) {
      return sqlite.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        for (const { sql, params = [] } of statements) sqlite.prepare(sql).run(...params);
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

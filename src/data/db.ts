export type SqlValue = string | number | null;

export interface Statement {
  sql: string;
  params?: SqlValue[];
}

/** The whole storage contract: read rows, or run statements in one transaction. */
export interface Db {
  all<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  batch(statements: Statement[]): Promise<void>;
}

export const stmt = (sql: string, ...params: SqlValue[]): Statement => ({ sql, params });

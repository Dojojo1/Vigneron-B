import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createDatabase } from '../src/index.js';

describe('createDatabase', () => {
  it('refuses anything that is not a PostgreSQL URL', () => {
    expect(() => createDatabase('not a url')).toThrow('valid PostgreSQL URL');
    expect(() => createDatabase('mysql://user@localhost/db')).toThrow('must use PostgreSQL');
  });

  it('does not open a connection when created', async () => {
    const database = createDatabase('postgresql://user:pass@127.0.0.1:1/heritage');
    expect(database.prisma).toBeDefined();
    await database.close();
  });
});

describe('migrations', () => {
  const folder = fileURLToPath(new URL('../prisma/migrations/', import.meta.url));
  const sql = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readFileSync(`${folder}${entry.name}/migration.sql`, 'utf8'))
    .join('\n');

  it('makes the permanent journal impossible to update, delete or truncate', () => {
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON "AuditEntry"/);
    expect(sql).toMatch(/BEFORE TRUNCATE ON "AuditEntry"/);
  });
});

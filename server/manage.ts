import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pool, transaction } from './db.ts';
import { hashPassword } from './passwords.ts';

const dbDirectory = resolve('db');

async function migrate() {
  const directory = resolve(dbDirectory, 'migrations');
  const [bootstrap, entries] = await Promise.all([
    readFile(resolve(dbDirectory, 'migration_table.sql'), 'utf8'),
    readdir(directory),
  ]);
  const files = entries.filter((file) => /^\d{3}_[\w-]+\.sql$/.test(file)).sort();
  const applied = await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(7100701)');
    await client.query(bootstrap);
    const result = await client.query<{ version: string }>('SELECT version FROM schema_migrations');
    const existing = new Set(result.rows.map((row) => row.version));
    const newVersions = [];
    for (const file of files) {
      const version = file.slice(0, -4);
      if (existing.has(version)) continue;
      await client.query(await readFile(resolve(directory, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
      newVersions.push(version);
    }
    return newVersions;
  });
  console.log(applied.length ? `Применены миграции: ${applied.join(', ')}` : 'Все миграции уже применены.');
}

async function seed() {
  const [adminHash, memberHash, sql] = await Promise.all([
    hashPassword('admin2026!'),
    hashPassword('member2026!'),
    readFile(resolve(dbDirectory, 'demo.sql'), 'utf8'),
  ]);
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(7100701)');
    const inserted = await client.query(`
      INSERT INTO app_users (username, display_name, password_hash, role)
      VALUES ('admin', 'Алина Коваль', $1, 'admin'), ('member', 'Никита Орлов', $2, 'member')
      ON CONFLICT (username) DO NOTHING`, [adminHash, memberHash]);
    if (inserted.rowCount === 1) {
      throw new Error('Один из демонстрационных логинов уже занят. Запустите наполнение в отдельной базе.');
    }
    if (inserted.rowCount === 2) await client.query(sql);
  });
  console.log('Демонстрационные данные готовы.');
}

try {
  switch (process.argv[2]) {
    case 'migrate': await migrate(); break;
    case 'seed': await seed(); break;
    default: throw new Error('Укажите migrate или seed.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

const fs = require('node:fs');
const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');
const run = require('node-pg-migrate').default;

config({ path: path.resolve(__dirname, '../../.env') });

function urlFor(dbName) {
  const u = new URL(process.env.DATABASE_URL_OWNER);
  u.pathname = `/${dbName}`;
  return u.toString();
}

const testUrl = urlFor('hsc_reservas_test');

async function main() {
  const admin = new Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await admin.connect();
  try {
    await admin.query('DROP DATABASE IF EXISTS hsc_reservas_test WITH (FORCE)');
    await admin.query('CREATE DATABASE hsc_reservas_test OWNER hsc_owner');
  } finally {
    await admin.end();
  }

  const preparo = new Client({ connectionString: testUrl });
  await preparo.connect();
  try {
    await preparo.query('CREATE SCHEMA IF NOT EXISTS app');
    await preparo.query('GRANT USAGE ON SCHEMA app TO hsc_app');
  } finally {
    await preparo.end();
  }

  await run({
    databaseUrl: testUrl,
    dir: path.resolve(__dirname, '../migrations'),
    migrationsTable: 'migrations',
    migrationsSchema: 'app',
    schema: 'app',
    direction: 'up',
    checkOrder: false,
    verbose: false,
  });
  console.log('Migracoes aplicadas no banco de teste.');

  const functionsDir = path.resolve(__dirname, '../functions');
  const files = fs
    .readdirSync(functionsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const client = new Client({ connectionString: testUrl });
  await client.connect();
  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(functionsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
        console.log(`Aplicado: ${file}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Falha em ${file}: ${e.message}`);
      }
    }
  } finally {
    await client.end();
  }
  console.log('Banco de teste pronto.');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});

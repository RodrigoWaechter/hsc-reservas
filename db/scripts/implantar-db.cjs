const fs = require('node:fs');
const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');
const run = require('node-pg-migrate').default;

config({ path: path.resolve(__dirname, '../../.env') });

// Implantacao do banco em producao (M8): migracoes + funcoes SQL.
// Nao aplica seeds: o banco do hospital inicia vazio (use criar-admin.cjs
// para o usuario inicial e cadastre o resto pelo sistema).

async function main() {
  const databaseUrl = process.env.DATABASE_URL_OWNER;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL_OWNER não configurado.');
  }

  // Banco novo: garante schema app (o e2e-db.cjs faz o mesmo localmente;
  // no compose o postgres-init.sh já cria, aqui é idempotente).
  const preparo = new Client({ connectionString: databaseUrl });
  await preparo.connect();
  try {
    await preparo.query('CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION hsc_owner');
    await preparo.query('GRANT USAGE ON SCHEMA app TO hsc_app');
  } finally {
    await preparo.end();
  }

  await run({
    databaseUrl,
    dir: path.resolve(__dirname, '../migrations'),
    migrationsTable: 'migrations',
    migrationsSchema: 'app',
    schema: 'app',
    direction: 'up',
    verbose: false,
  });
  console.log('Migracoes aplicadas.');

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const funcoesDir = path.resolve(__dirname, '../functions');
    const arquivos = fs
      .readdirSync(funcoesDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const arquivo of arquivos) {
      const sql = fs.readFileSync(path.join(funcoesDir, arquivo), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Falha em ${arquivo}: ${e.message}`);
      }
    }
    console.log(`Funcoes SQL aplicadas (${arquivos.length} arquivos).`);
  } finally {
    await client.end();
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('Falha na implantacao do banco:', error.message || error);
    process.exit(1);
  });

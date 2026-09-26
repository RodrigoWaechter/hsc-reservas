const fs = require('node:fs');
const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');

config({ path: path.resolve(__dirname, '../../.env') });

const functionsDir = path.resolve(__dirname, '../functions');

async function aplicarArquivos(client) {
  const files = fs
    .readdirSync(functionsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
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
}

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await client.connect();
  try {
    await aplicarArquivos(client);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});

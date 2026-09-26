const fs = require('node:fs');
const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');

config({ path: path.resolve(__dirname, '../../.env') });

const seedsDir = path.resolve(__dirname, '../seeds');

async function main() {
  if (!fs.existsSync(seedsDir)) {
    console.log('Nenhum seed para executar.');
    return;
  }
  const files = fs
    .readdirSync(seedsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (files.length === 0) {
    console.log('Nenhum seed para executar.');
    return;
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await client.connect();
  try {
    for (const file of files) {
      console.log(`Executando ${file}...`);
      const sql = fs.readFileSync(path.join(seedsDir, file), 'utf8');
      await client.query(sql);
    }
    console.log('Seeds aplicados.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Falha nos seeds:', error);
  process.exit(1);
});

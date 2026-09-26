const path = require('node:path');
const { config } = require('dotenv');
const run = require('node-pg-migrate').default;

config({ path: path.resolve(__dirname, '../../.env') });

const direction = process.argv[2] === 'down' ? 'down' : 'up';
const countArg = process.argv[3];

run({
  databaseUrl: process.env.DATABASE_URL_OWNER,
  dir: path.resolve(__dirname, '../migrations'),
  migrationsTable: 'migrations',
  migrationsSchema: 'app',
  schema: 'app',
  direction,
  count: countArg ? Number(countArg) : undefined,
  verbose: true,
})
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('Falha na migracao:', error);
    process.exit(1);
  });

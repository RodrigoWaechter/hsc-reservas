const fs = require('node:fs');
const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');
const run = require('node-pg-migrate').default;

config({ path: path.resolve(__dirname, '../../.env') });

const MODO = process.argv[2] ?? '';

function urlParaOwner(dbName) {
  const u = new URL(process.env.DATABASE_URL_OWNER);
  u.pathname = `/${dbName}`;
  return u.toString();
}

function urlParaApp(dbName) {
  const u = new URL(process.env.DATABASE_URL_APP);
  u.pathname = `/${dbName}`;
  return u.toString();
}

const e2eUrl = urlParaOwner('hsc_reservas_e2e');
const e2eUrlApp = urlParaApp('hsc_reservas_e2e');

async function encerrarSessoesApp() {
  try {
    const alvo = new Client({ connectionString: e2eUrlApp, connectionTimeoutMillis: 2000 });
    await alvo.connect();
    try {
      const encerradas = await alvo.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'hsc_reservas_e2e' AND pid <> pg_backend_pid() AND usename = current_user",
      );
      const n = encerradas.rows.filter((r) => r.pg_terminate_backend).length;
      if (n > 0) console.log(`Sessoes hsc_app encerradas: ${n}`);
    } finally {
      await alvo.end();
    }
  } catch {
    // Banco pode não existir ainda
  }
}

async function droparECriarBanco() {
  const admin = new Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await admin.connect();
  try {
    await admin.query('DROP DATABASE IF EXISTS hsc_reservas_e2e WITH (FORCE)');
    await admin.query('CREATE DATABASE hsc_reservas_e2e OWNER hsc_owner');
  } catch (e) {
    // Diagnóstico: quem estava conectado no momento do DROP
    try {
      const atv = await admin.query(
        "SELECT pid, usename, state, left(query,120) AS query FROM pg_stat_activity WHERE datname = 'hsc_reservas_e2e'",
      );
      console.error('Conexoes ativas em hsc_reservas_e2e:', JSON.stringify(atv.rows));
    } catch {
      /* sem diagnóstico */
    }
    throw e;
  } finally {
    await admin.end();
  }

  const preparo = new Client({ connectionString: e2eUrl });
  await preparo.connect();
  try {
    await preparo.query('CREATE SCHEMA IF NOT EXISTS app');
    await preparo.query('GRANT USAGE ON SCHEMA app TO hsc_app');
  } finally {
    await preparo.end();
  }

  await run({
    databaseUrl: e2eUrl,
    dir: path.resolve(__dirname, '../migrations'),
    migrationsTable: 'migrations',
    migrationsSchema: 'app',
    schema: 'app',
    direction: 'up',
    checkOrder: false,
    verbose: false,
  });
  console.log('Migracoes aplicadas no banco de E2E.');
}

async function aplicarFuncoes(client) {
  const functionsDir = path.resolve(__dirname, '../functions');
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
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`Falha em ${file}: ${e.message}`);
    }
  }
}

async function aplicarSeeds(client) {
  const seedsDir = path.resolve(__dirname, '../seeds');
  const seedFiles = fs.readdirSync(seedsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of seedFiles) {
    const sql = fs.readFileSync(path.join(seedsDir, file), 'utf8');
    await client.query(sql);
  }
  // Login direto nos testes (sem troca obrigatória de senha)
  await client.query('UPDATE app.usuario SET trocar_senha = false');
  await client.query(
    'UPDATE app.leito SET estado = $1 WHERE identificacao = $2',
    ['LIMPO', 'PA-01'],
  );
}

async function main() {
  if (MODO === '--reset') {
    // Limpa dados de negócio e reaplica seeds — rápido, sem recriar o banco.
    const client = new Client({ connectionString: e2eUrl });
    await client.connect();
    try {
      await client.query('BEGIN');
      try {
        await client.query(
          'TRUNCATE app.setor, app.usuario, app.usuario_setor, app.tipo_leito, app.convenio_acomodacao, app.colaborador_higienizacao, app.leito, app.reserva, app.execucao, app.historico RESTART IDENTITY CASCADE',
        );
        await aplicarSeeds(client);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
    } finally {
      await client.end();
    }
    console.log('Banco de E2E resetado (dados de negócio limpos).');
    return;
  }

  // Fluxo completo: encerra sessões, recria o banco e aplica tudo.
  await encerrarSessoesApp();
  await droparECriarBanco();

  const client = new Client({ connectionString: e2eUrl });
  await client.connect();
  try {
    await aplicarFuncoes(client);
    await aplicarSeeds(client);
    console.log('Banco de E2E pronto (seeds aplicados, trocar_senha = false).');
  } finally {
    await client.end();
  }
}

main().catch(async (e) => {
  console.error(e.message || e);
  process.exit(1);
});

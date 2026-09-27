const path = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

config({ path: path.resolve(__dirname, '../../.env') });

// Cria o usuario ADMIN inicial no primeiro arranque do servidor (M8).
// Defina ADMIN_EMAIL e ADMIN_SENHA no docker/.env; sem ADMIN_SENHA o
// script apenas avisa e sai. A senha fica com trocar_senha = true
// (o admin troca no primeiro login, RF03).

const NOME = process.env.ADMIN_NOME ?? 'Administrador HSC';
const EMAIL = process.env.ADMIN_EMAIL ?? '';
const SENHA = process.env.ADMIN_SENHA ?? '';

async function main() {
  if (!SENHA) {
    console.log('ADMIN_SENHA não definida — admin inicial não criado.');
    return;
  }
  if (!EMAIL) {
    throw new Error('ADMIN_EMAIL é obrigatório para criar o admin inicial.');
  }
  if (SENHA.length < 10) {
    throw new Error('ADMIN_SENHA deve ter pelo menos 10 caracteres.');
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await client.connect();
  try {
    const resultado = await client.query(
      `INSERT INTO app.usuario (nome, email, senha_hash, perfil, ativo, trocar_senha)
       SELECT $1, $2, $3, 'ADMIN'::app.usuario_perfil, true, true
       WHERE NOT EXISTS (SELECT 1 FROM app.usuario WHERE email = $2)`,
      [NOME, EMAIL, bcrypt.hashSync(SENHA, 10)],
    );
    if (resultado.rowCount === 0) {
      console.log(`Admin ${EMAIL} já existe — nada a fazer.`);
    } else {
      console.log(`Admin ${EMAIL} criado (troca de senha no primeiro login).`);
    }
  } finally {
    await client.end();
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('Falha ao criar o admin inicial:', error.message || error);
    process.exit(1);
  });

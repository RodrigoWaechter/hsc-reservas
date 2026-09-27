import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import { ErroApp } from './erros';
import type { Perfil } from './perfis';

export interface Contexto {
  id: string;
  perfil: Perfil;
  setores: string[];
}

export async function comContextoDoUsuario<T>(
  usuarioId: string,
  fn: (client: PoolClient, ctx: Contexto) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT set_config($1, $2, true)', ['app.user_id', usuarioId]);
    const usuario = await client.query<{ perfil: string }>(
      'SELECT perfil::text AS perfil FROM app.usuario WHERE id = $1 AND ativo',
      [usuarioId],
    );
    const linha = usuario.rows[0];
    if (!linha) {
      throw new ErroApp('USUARIO_INATIVO', 'Usuário inexistente ou desativado', 401);
    }
    const perfil = linha.perfil as Perfil;
    await client.query('SELECT set_config($1, $2, true)', ['app.perfil', perfil]);
    const setores = await client.query<{ setor_id: string }>(
      'SELECT us.setor_id::text AS setor_id FROM app.usuario_setor us WHERE us.usuario_id = $1',
      [usuarioId],
    );
    const listaSetores = setores.rows.map((r) => r.setor_id);
    await client.query('SELECT set_config($1, $2, true)', ['app.setores', listaSetores.join(',')]);
    const resultado = await fn(client, { id: usuarioId, perfil, setores: listaSetores });
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

export async function emTransacao<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (erro) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw erro;
  } finally {
    client.release();
  }
}

export async function chamar(
  client: PoolClient,
  nome: string,
  args: unknown[],
): Promise<unknown> {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(', ');
  const res = await client.query(`SELECT app.${nome}(${placeholders})`, args as never[]);
  const linha = res.rows[0];
  if (!linha) {
    return undefined;
  }
  const chave = Object.keys(linha)[0];
  return chave === undefined ? undefined : linha[chave];
}

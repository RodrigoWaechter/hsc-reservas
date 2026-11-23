import pg from 'pg';
import { config } from 'dotenv';

config();

function urlParaBanco(nome: string, base?: string): string {
  const url = new URL(base ?? process.env.DATABASE_URL_OWNER!);
  url.pathname = `/${nome}`;
  return url.toString();
}

export const ownerPool = new pg.Pool({ connectionString: urlParaBanco('hsc_reservas_test') });
export const appPool = new pg.Pool({
  connectionString: urlParaBanco('hsc_reservas_test', process.env.DATABASE_URL_APP!),
});

export type Perfil =
  | 'SETOR'
  | 'NIR'
  | 'CAMAREIRA'
  | 'HIGIENIZACAO'
  | 'GESTAO_HIGIENIZACAO'
  | 'GESTAO_MANUTENCAO'
  | 'OFICINA'
  | 'ADMIN';

export interface Contexto {
  perfil: Perfil | null;
  userId?: string | null;
  setores?: string[];
}

export async function comUsuario<T>(
  ctx: Contexto,
  fn: (c: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const c = await appPool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT set_config($1, $2, true)', ['app.user_id', ctx.userId ?? '']);
    await c.query('SELECT set_config($1, $2, true)', ['app.perfil', ctx.perfil ?? '']);
    await c.query('SELECT set_config($1, $2, true)', [
      'app.setores',
      (ctx.setores ?? []).join(','),
    ]);
    const resultado = await fn(c);
    await c.query('COMMIT');
    return resultado;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export async function chamar(c: pg.PoolClient, nome: string, args: unknown[]): Promise<unknown> {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(', ');
  const res = await c.query(`SELECT app.${nome}(${placeholders})`, args as never[]);
  const chave = Object.keys(res.rows[0] ?? {})[0];
  return res.rows[0]?.[chave];
}

export async function esperarErro(promise: Promise<unknown>, codigos: string[]): Promise<Error> {
  try {
    await promise;
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    if (codigos.some((c) => mensagem.includes(c))) return e as Error;
    throw new Error(`Erro inesperado: "${mensagem}" — esperava: ${codigos.join(' ou ')}`);
  }
  throw new Error(`Esperava erro (${codigos.join(' ou ')}), mas a chamada teve sucesso`);
}

export const ids = {
  setorPa: '00000000-0000-4000-8000-000000000001',
  setorAlas: '00000000-0000-4000-8000-000000000002',
  setorExterno: '00000000-0000-4000-8000-000000000005',
  tipoCrm: '00000000-0000-4000-8000-000000000003',
  convenioSus: '00000000-0000-4000-8000-000000000004',
  uSetorPa: '00000000-0000-4000-8000-000000000011',
  uSetorAlas: '00000000-0000-4000-8000-000000000012',
  uNir: '00000000-0000-4000-8000-000000000013',
  uCamareira: '00000000-0000-4000-8000-000000000014',
  uCarrinho: '00000000-0000-4000-8000-000000000015',
  colA: '00000000-0000-4000-8000-000000000021',
  colB: '00000000-0000-4000-8000-000000000022',
  tokenColA: '00000000-0000-4000-8000-0000000000a1',
  tokenColB: '00000000-0000-4000-8000-0000000000a2',
  colCam: '00000000-0000-4000-8000-000000000023',
  colCam2: '00000000-0000-4000-8000-000000000024',
  tokenCam: '00000000-0000-4000-8000-0000000000c1',
  tokenCam2: '00000000-0000-4000-8000-0000000000c2',
  uGestao: '00000000-0000-4000-8000-000000000019',
  leitos: {
    L1: '10000000-0000-4000-8000-000000000001',
    L2: '10000000-0000-4000-8000-000000000002',
    L3: '10000000-0000-4000-8000-000000000003',
    L4: '10000000-0000-4000-8000-000000000004',
    L5: '10000000-0000-4000-8000-000000000005',
    L6: '10000000-0000-4000-8000-000000000006',
  },
  tokens: {
    L1: '10000000-0000-4000-8000-000000000001',
    L2: '10000000-0000-4000-8000-000000000002',
    L3: '10000000-0000-4000-8000-000000000003',
    L4: '10000000-0000-4000-8000-000000000004',
    L5: '10000000-0000-4000-8000-000000000005',
    L6: '10000000-0000-4000-8000-000000000006',
  },
};

export function dadosReserva(setorId = ids.setorPa, atendimento = '123456') {
  return {
    setor_origem_id: setorId,
    atendimento,
    nome_paciente: 'Paciente Teste',
    data_nascimento: '1980-05-10',
    sexo: 'M',
    tipo_leito_id: ids.tipoCrm,
    convenio_id: ids.convenioSus,
    medico: 'Dr. Teste',
  };
}

export async function prepararBase(): Promise<void> {
  await ownerPool.query(
    'TRUNCATE app.historico, app.execucao, app.reserva, app.leito, app.colaborador_higienizacao, app.usuario_setor, app.usuario, app.tipo_leito, app.convenio_acomodacao, app.setor RESTART IDENTITY CASCADE',
  );
  await ownerPool.query(
    `INSERT INTO app.meta_tempo (tipo_limpeza, minutos_limpeza, minutos_vestir) VALUES
       ('LEITO', 40, 30), ('TERMINAL_PARCIAL', 40, 30), ('TERMINAL_COMPLETA', 40, 30)
     ON CONFLICT (tipo_limpeza) DO UPDATE
       SET minutos_limpeza = 40, minutos_vestir = 30, atualizado_em = NULL, atualizado_por = NULL`,
  );

  await ownerPool.query(
    "INSERT INTO app.setor (id, nome, solicitante) VALUES ($1, 'Pronto Atendimento', true), ($2, 'Alas', true), ($3, 'Externo', false)",
    [ids.setorPa, ids.setorAlas, ids.setorExterno],
  );
  await ownerPool.query("INSERT INTO app.tipo_leito (id, descricao) VALUES ($1, 'CRM')", [
    ids.tipoCrm,
  ]);
  await ownerPool.query("INSERT INTO app.convenio_acomodacao (id, descricao) VALUES ($1, 'SUS')", [
    ids.convenioSus,
  ]);
  await ownerPool.query(
    `INSERT INTO app.usuario (id, nome, email, senha_hash, perfil, trocar_senha) VALUES
      ($1, 'Setor PA', 'setor1@t.local', 'x', 'SETOR', false),
      ($2, 'Setor Alas', 'setor2@t.local', 'x', 'SETOR', false),
      ($3, 'NIR', 'nir@t.local', 'x', 'NIR', false),
      ($4, 'Camareira', 'cam@t.local', 'x', 'CAMAREIRA', false),
      ($5, 'Carrinho', 'car@t.local', 'x', 'HIGIENIZACAO', false),
      ($6, 'Gestão Higienização', 'gestao@t.local', 'x', 'GESTAO_HIGIENIZACAO', false)`,
    [ids.uSetorPa, ids.uSetorAlas, ids.uNir, ids.uCamareira, ids.uCarrinho, ids.uGestao],
  );
  await ownerPool.query('INSERT INTO app.usuario_setor VALUES ($1, $2), ($3, $4)', [
    ids.uSetorPa,
    ids.setorPa,
    ids.uSetorAlas,
    ids.setorAlas,
  ]);
  await ownerPool.query(
    'INSERT INTO app.colaborador_higienizacao (id, nome, qr_token) VALUES ($1, $2, $3), ($4, $5, $6)',
    [ids.colA, 'Maria', ids.tokenColA, ids.colB, 'Ana', ids.tokenColB],
  );
  await ownerPool.query(
    `INSERT INTO app.colaborador_higienizacao (id, nome, qr_token, funcao) VALUES
      ($1, 'Beatriz', $2, 'CAMAREIRA'), ($3, 'Patrícia', $4, 'CAMAREIRA')`,
    [ids.colCam, ids.tokenCam, ids.colCam2, ids.tokenCam2],
  );
  await ownerPool.query(
    `INSERT INTO app.leito (id, setor_id, identificacao, estado, qr_token) VALUES
      ($1, $7, '101A', 'SUJO', $9),
      ($2, $7, '101B', 'SUJO', $10),
      ($3, $7, '101C', 'LIMPO', $11),
      ($4, $7, '101D', 'PRONTO', $12),
      ($5, $7, '101E', 'SUJO', $13),
      ($6, $8, '201A', 'SUJO', $14)`,
    [
      ids.leitos.L1,
      ids.leitos.L2,
      ids.leitos.L3,
      ids.leitos.L4,
      ids.leitos.L5,
      ids.leitos.L6,
      ids.setorPa,
      ids.setorAlas,
      ids.tokens.L1,
      ids.tokens.L2,
      ids.tokens.L3,
      ids.tokens.L4,
      ids.tokens.L5,
      ids.tokens.L6,
    ],
  );
}

export interface RespostaChecklist {
  ordem: number;
  conforme: boolean;
  manutencao?: boolean;
  observacao?: string | null;
}

export async function checklistConforme(
  modelo: 'LEITO' | 'TERMINAL' = 'LEITO',
): Promise<{ respostas: RespostaChecklist[] }> {
  const res = await ownerPool.query(
    'SELECT ordem FROM app.checklist_item WHERE modelo = $1 AND ativo ORDER BY ordem',
    [modelo],
  );
  return { respostas: res.rows.map((r) => ({ ordem: Number(r.ordem), conforme: true })) };
}

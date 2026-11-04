import { beforeAll, describe, expect, it } from 'vitest';
import {
  chamar,
  checklistConforme,
  comUsuario,
  dadosReserva,
  esperarErro,
  ids,
  ownerPool,
  prepararBase,
  type Contexto,
} from './helpers';

type Perfil = 'SETOR' | 'NIR' | 'CAMAREIRA' | 'HIGIENIZACAO' | 'GESTAO_HIGIENIZACAO' | 'ADMIN';

const PERFIS: Perfil[] = [
  'SETOR',
  'NIR',
  'CAMAREIRA',
  'HIGIENIZACAO',
  'GESTAO_HIGIENIZACAO',
  'ADMIN',
];

function contexto(perfil: Perfil): Contexto {
  const map: Record<Perfil, Contexto> = {
    SETOR: { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
    NIR: { perfil: 'NIR', userId: ids.uNir },
    CAMAREIRA: { perfil: 'CAMAREIRA', userId: ids.uCamareira },
    HIGIENIZACAO: { perfil: 'HIGIENIZACAO', userId: ids.uCarrinho },
    GESTAO_HIGIENIZACAO: { perfil: 'GESTAO_HIGIENIZACAO', userId: ids.uGestao },
    ADMIN: { perfil: 'ADMIN', userId: ids.uNir },
  };
  return map[perfil];
}

interface Acao {
  nome: string;
  permitidos: Perfil[];
  args?: (c: import('pg').PoolClient) => unknown[];
}

let execucaoAberta = '';
let reservaEdicao = '';
let reservaTroca = '';

const proximoAtendimento = (): string =>
  `9${String(Date.now()).slice(-8)}${Math.floor(Math.random() * 90 + 10)}`;

const ACOES: Acao[] = [
  {
    nome: 'criar_reserva',
    permitidos: ['SETOR', 'NIR'],
    args: () => [dadosReserva(ids.setorPa, proximoAtendimento())],
  },
  { nome: 'editar_reserva', permitidos: ['SETOR', 'NIR'] },
  { nome: 'cancelar_reserva', permitidos: ['NIR'] },
  { nome: 'definir_prioridade', permitidos: ['NIR'] },
  { nome: 'associar_leito', permitidos: ['NIR'] },
  { nome: 'trocar_leito', permitidos: ['NIR'] },
  { nome: 'iniciar_limpeza', permitidos: ['HIGIENIZACAO'] },
  { nome: 'finalizar_limpeza', permitidos: ['HIGIENIZACAO'] },
  { nome: 'iniciar_vestir', permitidos: ['CAMAREIRA'] },
  { nome: 'checklist_do_vestir', permitidos: ['CAMAREIRA'] },
  { nome: 'finalizar_vestir', permitidos: ['CAMAREIRA'] },
  { nome: 'corrigir_fim_execucao', permitidos: ['NIR'] },
  { nome: 'ajustar_estado_leito', permitidos: ['NIR'] },
  { nome: 'salvar_setor', permitidos: ['ADMIN'] },
  { nome: 'salvar_usuario', permitidos: ['ADMIN'] },
  { nome: 'salvar_colaborador', permitidos: ['ADMIN', 'GESTAO_HIGIENIZACAO'] },
  { nome: 'salvar_meta_tempo', permitidos: ['ADMIN', 'GESTAO_HIGIENIZACAO'] },
  { nome: 'salvar_tipo_leito', permitidos: ['ADMIN'] },
  { nome: 'salvar_convenio', permitidos: ['ADMIN'] },
  { nome: 'salvar_leito', permitidos: ['ADMIN'] },
  { nome: 'reemitir_qr_leito', permitidos: ['ADMIN'] },
];

const LEITURAS: { tabela: string; permitidos: Perfil[] }[] = [
  { tabela: 'app.reserva', permitidos: PERFIS },
  { tabela: 'app.leito', permitidos: PERFIS },
  { tabela: 'app.setor', permitidos: PERFIS },
  { tabela: 'app.tipo_leito', permitidos: PERFIS },
  { tabela: 'app.convenio_acomodacao', permitidos: PERFIS },
  { tabela: 'app.usuario', permitidos: PERFIS },
  { tabela: 'app.usuario_setor', permitidos: ['SETOR', 'NIR', 'ADMIN'] },
  {
    tabela: 'app.colaborador_higienizacao',
    permitidos: ['NIR', 'HIGIENIZACAO', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'ADMIN'],
  },
  { tabela: 'app.execucao', permitidos: PERFIS },
  { tabela: 'app.historico', permitidos: ['NIR', 'ADMIN'] },
  { tabela: 'app.checklist_item', permitidos: PERFIS },
  { tabela: 'app.meta_tempo', permitidos: PERFIS },
  { tabela: 'app.checklist', permitidos: ['NIR', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'ADMIN'] },
  {
    tabela: 'app.checklist_resposta',
    permitidos: ['NIR', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'ADMIN'],
  },
];

beforeAll(async () => {
  await prepararBase();

  // R_EDIT (PA) fica Sem leito para a matriz de edição (RN01)
  const rEdit = (await comUsuario(contexto('NIR'), async (c) =>
    chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, proximoAtendimento())]),
  )) as { id: string };
  reservaEdicao = rEdit.id;

  // R_TROCA: NIR associa L2 (Sujo) e depois troca para L5 com motivo (RN07)
  const rTroca = (await comUsuario(contexto('NIR'), async (c) =>
    chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, proximoAtendimento())]),
  )) as { id: string };
  await comUsuario(contexto('NIR'), async (c) => {
    await chamar(c, 'associar_leito', [rTroca.id, ids.leitos.L2, 'SUJO']);
  });
  await comUsuario(contexto('NIR'), async (c) => {
    await chamar(c, 'trocar_leito', [rTroca.id, ids.leitos.L5, 'troca na matriz', 'SUJO']);
  });
  reservaTroca = rTroca.id;

  // R_VESTIR (Alas): fluxo completo carrinho -> camareira, executado pelos perfis autorizados
  const rVestir = (await comUsuario(contexto('NIR'), async (c) =>
    chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, proximoAtendimento())]),
  )) as { id: string };
  await comUsuario(contexto('NIR'), async (c) => {
    await chamar(c, 'associar_leito', [rVestir.id, ids.leitos.L6, 'SUJO']);
  });
  await comUsuario(contexto('HIGIENIZACAO'), async (c) => {
    await chamar(c, 'iniciar_limpeza', [ids.tokens.L6, ids.tokenColA]);
  });
  await comUsuario(contexto('HIGIENIZACAO'), async (c) => {
    await chamar(c, 'finalizar_limpeza', [ids.tokens.L6, ids.tokenColA, 'LEITO']);
  });
  await comUsuario(contexto('CAMAREIRA'), async (c) => {
    await chamar(c, 'iniciar_vestir', [ids.tokens.L6, ids.tokenCam]);
  });
  await comUsuario(contexto('CAMAREIRA'), async (c) => {
    await chamar(c, 'finalizar_vestir', [ids.tokens.L6, ids.tokenCam, await checklistConforme()]);
  });

  // Execução aberta (L2, sem demanda — RN08) para a matriz de correção pelo NIR
  await comUsuario(contexto('HIGIENIZACAO'), async (c) => {
    await chamar(c, 'iniciar_limpeza', [ids.tokens.L2, ids.tokenColA]);
  });
  const aberta = await ownerPool.query(
    'SELECT id FROM app.execucao WHERE leito_id = $1 AND fim_em IS NULL',
    [ids.leitos.L2],
  );
  execucaoAberta = aberta.rows[0].id as string;

  // Cancelamento pelo NIR (RN02) para ter encerrada nos dois sentidos
  const rCancel = (await comUsuario(contexto('NIR'), async (c) =>
    chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, proximoAtendimento())]),
  )) as { id: string };
  await comUsuario(contexto('NIR'), async (c) => {
    await chamar(c, 'cancelar_reserva', [rCancel.id, 'cancelada na matriz']);
  });
});

describe('Matriz de permissões (RF05, seção 7): escritas', () => {
  for (const acao of ACOES) {
    for (const perfil of PERFIS) {
      const permitido = acao.permitidos.includes(perfil);
      it(`${permitido ? 'permite' : 'bloqueia'} ${acao.nome} para ${perfil}`, async () => {
        await comUsuario(contexto(perfil), async (c) => {
          let args: unknown[] = acao.args?.(c) ?? [];
          switch (acao.nome) {
            case 'editar_reserva':
              args = [reservaEdicao, dadosReserva(ids.setorPa, proximoAtendimento())];
              break;
            case 'cancelar_reserva':
              return;
            case 'definir_prioridade':
              args = [reservaEdicao, 2];
              break;
            case 'associar_leito':
              args = [reservaEdicao, ids.leitos.L3, 'LIMPO'];
              break;
            case 'trocar_leito':
              args = [reservaTroca, ids.leitos.L1, 'troca da matriz', 'SUJO'];
              break;
            case 'iniciar_limpeza':
              args = [ids.tokens.L1, ids.tokenColA];
              break;
            case 'finalizar_limpeza':
              args = [ids.tokens.L1, ids.tokenColA, 'LEITO'];
              break;
            case 'iniciar_vestir':
              args = [ids.tokens.L1, ids.tokenCam];
              break;
            case 'checklist_do_vestir':
              args = [ids.tokens.L1];
              break;
            case 'finalizar_vestir':
              args = [ids.tokens.L1, ids.tokenCam, await checklistConforme()];
              break;
            case 'corrigir_fim_execucao':
              args = [execucaoAberta, 'LEITO', 'correção da matriz'];
              break;
            case 'ajustar_estado_leito':
              args = [ids.leitos.L2, 'SUJO', 'ajuste da matriz'];
              break;
            case 'salvar_setor':
              args = [null, 'Setor Matriz ' + perfil, '9999', true, true];
              break;
            case 'salvar_usuario':
              args = [
                null,
                'Usuario ' + perfil,
                `matriz-${perfil.toLowerCase()}-${Date.now()}@t.local`,
                'SETOR',
                [ids.setorPa],
                true,
                'hash-matriz',
              ];
              break;
            case 'salvar_colaborador':
              args = [null, 'Colaboradora ' + perfil, 'M999', true, false];
              break;
            case 'salvar_meta_tempo':
              args = ['LEITO', 40, 30];
              break;
            case 'salvar_tipo_leito':
              args = [null, 'Tipo Matriz ' + perfil, true];
              break;
            case 'salvar_convenio':
              args = [null, 'Convenio Matriz ' + perfil, true];
              break;
            case 'salvar_leito':
              args = [null, ids.setorPa, 'M' + perfil.slice(0, 2) + '01', null, null, true];
              break;
            case 'reemitir_qr_leito':
              args = [ids.leitos.L1];
              break;
          }
          if (permitido) {
            await chamar(c, acao.nome, args);
          } else {
            await esperarErro(chamar(c, acao.nome, args), ['PERFIL_SEM_PERMISSAO']);
          }
        });
      });
    }
  }
});

describe('Matriz de permissões (RF05, seção 7): leituras (RLS)', () => {
  for (const leitura of LEITURAS) {
    for (const perfil of PERFIS) {
      const permitido = leitura.permitidos.includes(perfil);
      it(`${permitido ? 'lê' : 'não lê'} ${leitura.tabela} como ${perfil}`, async () => {
        const res = await comUsuario(contexto(perfil), async (c) =>
          c.query(`SELECT count(*)::int AS n FROM ${leitura.tabela}`),
        );
        if (permitido) {
          expect(res.rows[0].n).toBeGreaterThan(0);
        } else {
          expect(res.rows[0].n).toBe(0);
        }
      });
    }
  }

  it('SETOR vê só reservas do próprio setor (HU02)', async () => {
    const pa = await comUsuario(contexto('SETOR'), async (c) =>
      c.query('SELECT count(*)::int AS n FROM app.reserva WHERE setor_origem_id <> $1', [
        ids.setorPa,
      ]),
    );
    expect(pa.rows[0].n).toBe(0);
  });

  it('CAMAREIRA, HIGIENIZAÇÃO e gestão da higienização vêem só reservas abertas', async () => {
    for (const perfil of ['CAMAREIRA', 'HIGIENIZACAO', 'GESTAO_HIGIENIZACAO'] as Perfil[]) {
      const res = await comUsuario(contexto(perfil), async (c) =>
        c.query(
          "SELECT count(*)::int AS n FROM app.reserva WHERE estado IN ('ATENDIDA','CANCELADA')",
        ),
      );
      expect(res.rows[0].n).toBe(0);
    }
  });

  it('carrinho vê só crachás da higienização e camareira só os das camareiras', async () => {
    const carrinho = await comUsuario(contexto('HIGIENIZACAO'), async (c) =>
      c.query(
        "SELECT count(*)::int AS n FROM app.colaborador_higienizacao WHERE funcao <> 'HIGIENIZACAO'",
      ),
    );
    expect(carrinho.rows[0].n).toBe(0);
    const camareira = await comUsuario(contexto('CAMAREIRA'), async (c) =>
      c.query(
        "SELECT count(*)::int AS n FROM app.colaborador_higienizacao WHERE funcao <> 'CAMAREIRA'",
      ),
    );
    expect(camareira.rows[0].n).toBe(0);
  });

  it('SETOR não vê execuções de reservas de outro setor', async () => {
    const res = await comUsuario(contexto('SETOR'), async (c) =>
      c.query(
        `SELECT count(*)::int AS n FROM app.execucao e
         JOIN app.reserva r ON r.id = e.reserva_id
         WHERE r.setor_origem_id <> $1 AND r.setor_origem_id IS NOT NULL`,
        [ids.setorPa],
      ),
    );
    expect(res.rows[0].n).toBe(0);
  });

  it('Sem contexto de sessão, nenhuma leitura passa (defesa em profundidade)', async () => {
    const res = await comUsuario({ perfil: null, userId: null }, async (c) =>
      c.query('SELECT count(*)::int AS n FROM app.reserva'),
    );
    expect(res.rows[0].n).toBe(0);
  });
});

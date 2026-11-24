import { beforeEach, describe, expect, it } from 'vitest';
import {
  chamar,
  checklistConforme,
  comUsuario,
  esperarErro,
  ids,
  ownerPool,
  prepararBase,
} from './helpers';

const uGestaoManutencao = '00000000-0000-4000-8000-000000000031';
const uOficinaEletrica = '00000000-0000-4000-8000-000000000032';
const uOficinaPintura = '00000000-0000-4000-8000-000000000033';

const camareira = { perfil: 'CAMAREIRA' as const, userId: ids.uCamareira };
const gestao = { perfil: 'GESTAO_MANUTENCAO' as const, userId: uGestaoManutencao };
const eletrica = { perfil: 'OFICINA' as const, userId: uOficinaEletrica };
const pintura = { perfil: 'OFICINA' as const, userId: uOficinaPintura };
const gestaoHig = { perfil: 'GESTAO_HIGIENIZACAO' as const, userId: ids.uGestao };

// JPEG mínimo: começa com FF D8 FF e passa do tamanho mínimo.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

let oficinas: Record<string, string>;
let colaboradores: Record<string, string>;

beforeEach(async () => {
  await prepararBase();
  const o = await ownerPool.query<{ id: string; nome: string }>('SELECT id, nome FROM app.oficina');
  oficinas = Object.fromEntries(o.rows.map((r) => [r.nome, r.id]));
  const c = await ownerPool.query<{ id: string; nome: string }>(
    'SELECT id, nome FROM app.colaborador_manutencao',
  );
  colaboradores = Object.fromEntries(c.rows.map((r) => [r.nome, r.id]));
  await ownerPool.query(
    `INSERT INTO app.usuario (id, nome, email, senha_hash, perfil, trocar_senha, oficina_id) VALUES
      ($1, 'Gestão Manutenção', 'gm@t.local', 'x', 'GESTAO_MANUTENCAO', false, NULL),
      ($2, 'Oficina Elétrica', 'eletrica@t.local', 'x', 'OFICINA', false, $4),
      ($3, 'Oficina Pintura', 'pintura@t.local', 'x', 'OFICINA', false, $5)`,
    [uGestaoManutencao, uOficinaEletrica, uOficinaPintura, oficinas['Elétrica'], oficinas['Pintura']],
  );
});

async function abrir(): Promise<string> {
  const r = (await comUsuario(camareira, (c) =>
    chamar(c, 'abrir_ticket', [ids.leitos.L1, null, 'Lâmpada da cabeceira queimada', ids.tokenCam]),
  )) as { id: string; numero: number };
  return r.id;
}

async function eventos(ticketId: string): Promise<{ tipo: string; autor_nome: string }[]> {
  const res = await ownerPool.query(
    'SELECT tipo, autor_nome FROM app.ticket_evento WHERE ticket_id = $1 ORDER BY id',
    [ticketId],
  );
  return res.rows;
}

describe('Tickets de manutenção', () => {
  it('oficinas e colaboradores da lista do hospital vêm cadastrados', async () => {
    expect(Object.keys(oficinas)).toHaveLength(10);
    const eletrica = await ownerPool.query(
      `SELECT cm.nome FROM app.colaborador_oficina co
       JOIN app.colaborador_manutencao cm ON cm.id = co.colaborador_id
       WHERE co.oficina_id = $1 ORDER BY cm.nome`,
      [oficinas['Elétrica']],
    );
    expect(eletrica.rows.map((r) => r.nome)).toEqual([
      'Allan Daaibs Hasselmann Teixeira',
      'Carlos Alcemar',
      'Elio Miguel Henn',
    ]);
    const terceiras = await ownerPool.query(
      'SELECT nome FROM app.oficina WHERE terceirizada ORDER BY ordem',
    );
    expect(terceiras.rows.map((r) => r.nome)).toEqual(['Climatização', 'Mecânica', 'Obras']);
  });

  it('percorre o fluxo completo e registra quem fez cada passo', async () => {
    const id = await abrir();
    const elio = colaboradores['Elio Miguel Henn'];

    await comUsuario(camareira, (c) => chamar(c, 'adicionar_foto_ticket', [id, 'ABERTURA', 'image/jpeg', JPEG]));
    await comUsuario(gestao, (c) =>
      chamar(c, 'encaminhar_ticket', [id, oficinas['Elétrica'], 'Prioridade, leito reservado']),
    );
    await comUsuario(eletrica, (c) => chamar(c, 'iniciar_reparo_ticket', [id, elio, null]));
    await comUsuario(eletrica, (c) =>
      chamar(c, 'concluir_reparo_ticket', [id, 'Troquei a lâmpada']),
    );
    await comUsuario(gestao, (c) => chamar(c, 'revisar_ticket', [id, false, 'Ainda pisca']));
    await comUsuario(eletrica, (c) => chamar(c, 'concluir_reparo_ticket', [id, 'Troquei o reator']));
    await comUsuario(gestao, (c) => chamar(c, 'revisar_ticket', [id, true, null]));

    const t = await ownerPool.query(
      `SELECT estado::text, aberto_por_nome, responsavel_id, encerrado_em IS NOT NULL AS encerrado
       FROM app.ticket WHERE id = $1`,
      [id],
    );
    expect(t.rows[0]).toEqual({
      estado: 'FINALIZADO',
      aberto_por_nome: 'Beatriz',
      responsavel_id: elio,
      encerrado: true,
    });
    expect(await eventos(id)).toEqual([
      { tipo: 'ABERTO', autor_nome: 'Beatriz' },
      { tipo: 'ENCAMINHADO', autor_nome: 'Gestão Manutenção' },
      { tipo: 'REPARO_INICIADO', autor_nome: 'Oficina Elétrica' },
      { tipo: 'REPARO_CONCLUIDO', autor_nome: 'Oficina Elétrica' },
      { tipo: 'DEVOLVIDO', autor_nome: 'Gestão Manutenção' },
      { tipo: 'REPARO_CONCLUIDO', autor_nome: 'Oficina Elétrica' },
      { tipo: 'FINALIZADO', autor_nome: 'Gestão Manutenção' },
    ]);
  });

  it('oficina só vê e mexe nos tickets encaminhados a ela', async () => {
    const id = await abrir();
    await comUsuario(eletrica, async (c) => {
      expect((await c.query('SELECT id FROM app.ticket')).rows).toHaveLength(0);
    });
    await comUsuario(gestao, (c) => chamar(c, 'encaminhar_ticket', [id, oficinas['Elétrica'], null]));
    // A camareira abre, mas não vê ticket nenhum, nem o que ela mesma abriu.
    await comUsuario(camareira, async (c) => {
      expect((await c.query('SELECT id FROM app.ticket')).rows).toHaveLength(0);
      expect((await c.query('SELECT id FROM app.ticket_evento')).rows).toHaveLength(0);
      expect((await c.query('SELECT id FROM app.ticket_foto')).rows).toHaveLength(0);
    });
    // Depois de encaminhado, nem foto ela anexa mais.
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'adicionar_foto_ticket', [id, 'ABERTURA', 'image/jpeg', JPEG]), [
        'TICKET_NAO_ENCONTRADO',
      ]),
    );
    await comUsuario(eletrica, async (c) => {
      expect((await c.query('SELECT id FROM app.ticket')).rows).toHaveLength(1);
      expect((await c.query('SELECT id FROM app.ticket_evento')).rows).toHaveLength(2);
    });
    await comUsuario(pintura, async (c) => {
      expect((await c.query('SELECT id FROM app.ticket')).rows).toHaveLength(0);
      await esperarErro(
        chamar(c, 'iniciar_reparo_ticket', [id, colaboradores['Alvino Franco Lima'], null]),
        ['TICKET_DE_OUTRA_OFICINA'],
      );
    });
    // Gestão da higienização acompanha todos, sem poder alterar.
    await comUsuario(gestaoHig, async (c) => {
      expect((await c.query('SELECT id FROM app.ticket')).rows).toHaveLength(1);
      await esperarErro(chamar(c, 'encaminhar_ticket', [id, oficinas['Pintura'], null]), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });
  });

  it('responsável precisa ser da oficina; serviço terceiro dispensa', async () => {
    const id = await abrir();
    await comUsuario(gestao, (c) => chamar(c, 'encaminhar_ticket', [id, oficinas['Elétrica'], null]));
    await comUsuario(eletrica, (c) =>
      esperarErro(chamar(c, 'iniciar_reparo_ticket', [id, null, null]), [
        'RESPONSAVEL_OBRIGATORIO',
      ]),
    );
    await comUsuario(eletrica, (c) =>
      esperarErro(
        chamar(c, 'iniciar_reparo_ticket', [id, colaboradores['Alvino Franco Lima'], null]),
        ['RESPONSAVEL_INVALIDO'],
      ),
    );

    const outro = await abrir();
    await comUsuario(gestao, async (c) => {
      await chamar(c, 'encaminhar_ticket', [outro, oficinas['Climatização'], null]);
      await chamar(c, 'iniciar_reparo_ticket', [outro, null, 'Empresa Frio Sul']);
    });
    const t = await ownerPool.query('SELECT estado::text FROM app.ticket WHERE id = $1', [outro]);
    expect(t.rows[0].estado).toBe('EM_REPARO');
  });

  it('camareira abre com crachá; carrinho e oficina não abrem', async () => {
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'abrir_ticket', [ids.leitos.L1, null, 'Problema', null]), [
        'CAMPO_OBRIGATORIO',
      ]),
    );
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, (c) =>
      esperarErro(chamar(c, 'abrir_ticket', [ids.leitos.L1, null, 'Problema', null]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
    await comUsuario(eletrica, (c) =>
      esperarErro(chamar(c, 'abrir_ticket', [null, 'Corredor', 'Problema', null]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
    // Gestão abre sem crachá, num local que não é leito.
    const r = (await comUsuario(gestaoHig, (c) =>
      chamar(c, 'abrir_ticket', [null, 'Corredor do 4º andar', 'Piso solto', null]),
    )) as { numero: number };
    expect(r.numero).toBeGreaterThan(0);
  });

  it('recusa arquivo que não é imagem e transição fora de ordem', async () => {
    const id = await abrir();
    await comUsuario(camareira, (c) =>
      esperarErro(
        chamar(c, 'adicionar_foto_ticket', [id, 'ABERTURA', 'image/jpeg', Buffer.alloc(300, 65)]),
        ['FOTO_INVALIDA'],
      ),
    );
    await comUsuario(gestao, (c) =>
      esperarErro(chamar(c, 'concluir_reparo_ticket', [id, 'feito']), ['TICKET_ESTADO_INVALIDO']),
    );
    await comUsuario(gestao, (c) =>
      esperarErro(chamar(c, 'cancelar_ticket', [id, '']), ['MOTIVO_OBRIGATORIO']),
    );
  });

  it('item "Manutenção" do checklist do vestir abre um ticket', async () => {
    const ck = await checklistConforme('LEITO');
    ck.respostas[0] = {
      ordem: ck.respostas[0].ordem,
      conforme: false,
      manutencao: true,
      observacao: 'Não acende',
    };
    const r = (await comUsuario(camareira, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L3, ids.tokenCam]);
      return chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam, ck]);
    })) as { tickets: { ordem: number; id: string }[] };
    expect(r.tickets).toHaveLength(1);
    const t = await ownerPool.query(
      'SELECT descricao, origem, leito_id, aberto_por_nome FROM app.ticket WHERE id = $1',
      [r.tickets[0]?.id],
    );
    expect(t.rows[0]).toEqual({
      descricao: 'Luz de cabeceira: Não acende',
      origem: 'CHECKLIST',
      leito_id: ids.leitos.L3,
      aberto_por_nome: 'Beatriz',
    });
  });

  it('gestão de manutenção cadastra colaborador e aloca em oficinas', async () => {
    const id = (await comUsuario(gestao, (c) =>
      chamar(c, 'salvar_colaborador_manutencao', [
        null,
        'Novo Eletricista',
        true,
        [oficinas['Elétrica'], oficinas['Equipamento']],
      ]),
    )) as string;
    const res = await ownerPool.query(
      'SELECT count(*)::int AS n FROM app.colaborador_oficina WHERE colaborador_id = $1',
      [id],
    );
    expect(res.rows[0].n).toBe(2);
    await comUsuario(eletrica, (c) =>
      esperarErro(chamar(c, 'salvar_colaborador_manutencao', [null, 'X', true, []]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
  });
});

describe('Registro no sistema interno', () => {
  async function ticket(id: string): Promise<Record<string, unknown>> {
    const res = await ownerPool.query(
      `SELECT estado::text, protocolo_externo, encerrado_em IS NOT NULL AS encerrado, oficina_id
       FROM app.ticket WHERE id = $1`,
      [id],
    );
    return res.rows[0];
  }

  it('gestão da higienização registra e o ticket encerra', async () => {
    const id = await abrir();
    await comUsuario(gestaoHig, (c) =>
      chamar(c, 'registrar_ticket_sistema_interno', [id, ' OS 4521 ', 'Lançado no MV']),
    );
    expect(await ticket(id)).toEqual({
      estado: 'REGISTRADO',
      protocolo_externo: 'OS 4521',
      encerrado: true,
      oficina_id: null,
    });
    const ultimo = await ownerPool.query(
      `SELECT tipo, autor_nome, estado_novo::text, observacao FROM app.ticket_evento
       WHERE ticket_id = $1 ORDER BY id DESC LIMIT 1`,
      [id],
    );
    expect(ultimo.rows[0]).toEqual({
      tipo: 'REGISTRADO',
      autor_nome: 'Gestão Higienização',
      estado_novo: 'REGISTRADO',
      observacao: 'Lançado no MV',
    });
  });

  it('número do chamado é opcional', async () => {
    const id = await abrir();
    await comUsuario(gestaoHig, (c) =>
      chamar(c, 'registrar_ticket_sistema_interno', [id, '  ', null]),
    );
    expect(await ticket(id)).toMatchObject({ estado: 'REGISTRADO', protocolo_externo: null });
  });

  it('não registra ticket encerrado nem por quem não é gestão da higienização', async () => {
    const id = await abrir();
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'registrar_ticket_sistema_interno', [id, null, null]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
    await comUsuario(eletrica, (c) =>
      esperarErro(chamar(c, 'registrar_ticket_sistema_interno', [id, null, null]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
    await comUsuario(gestaoHig, (c) =>
      chamar(c, 'registrar_ticket_sistema_interno', [id, 'OS 1', null]),
    );
    await comUsuario(gestaoHig, (c) =>
      esperarErro(chamar(c, 'registrar_ticket_sistema_interno', [id, 'OS 2', null]), [
        'TICKET_ESTADO_INVALIDO',
      ]),
    );
    expect(await ticket(id)).toMatchObject({ protocolo_externo: 'OS 1' });

    const cancelado = await abrir();
    await comUsuario(gestao, (c) => chamar(c, 'cancelar_ticket', [cancelado, 'Duplicado']));
    await comUsuario(gestaoHig, (c) =>
      esperarErro(chamar(c, 'registrar_ticket_sistema_interno', [cancelado, null, null]), [
        'TICKET_ESTADO_INVALIDO',
      ]),
    );
    await comUsuario(gestaoHig, (c) =>
      esperarErro(chamar(c, 'cancelar_ticket', [id, 'Engano']), ['TICKET_ESTADO_INVALIDO']),
    );
  });

  it('foto não entra em ticket registrado', async () => {
    const id = await abrir();
    await comUsuario(gestaoHig, (c) =>
      chamar(c, 'registrar_ticket_sistema_interno', [id, null, null]),
    );
    await comUsuario(gestaoHig, (c) =>
      esperarErro(chamar(c, 'adicionar_foto_ticket', [id, 'ABERTURA', 'image/jpeg', JPEG]), [
        'TICKET_ESTADO_INVALIDO',
      ]),
    );
  });

  it('gestão da higienização cancela com motivo', async () => {
    const id = await abrir();
    await comUsuario(gestaoHig, (c) => chamar(c, 'cancelar_ticket', [id, 'Duplicado']));
    expect(await ticket(id)).toMatchObject({ estado: 'CANCELADO', encerrado: true });
  });
});

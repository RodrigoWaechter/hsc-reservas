import { beforeEach, describe, expect, it } from 'vitest';
import {
  chamar,
  comUsuario,
  dadosReserva,
  esperarErro,
  ids,
  ownerPool,
  prepararBase,
  type Contexto,
} from './helpers';

beforeEach(() => prepararBase());

const ctxSetorPa: Contexto = { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] };
const ctxSetorAlas: Contexto = {
  perfil: 'SETOR',
  userId: ids.uSetorAlas,
  setores: [ids.setorAlas],
};
const ctxNir: Contexto = { perfil: 'NIR', userId: ids.uNir };
const ctxCamareira: Contexto = { perfil: 'CAMAREIRA', userId: ids.uCamareira };
const ctxCarrinho: Contexto = { perfil: 'HIGIENIZACAO', userId: ids.uCarrinho };

describe('Visibilidade de reservas (HU02, matriz seção 7)', () => {
  it('Setor vê só as reservas do seu setor, nem pela API nem por SQL', async () => {
    await comUsuario(ctxNir, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9101')]);
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '9102')]);
    });

    const pa = await comUsuario(ctxSetorPa, async (c) =>
      c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(pa.rows[0].n)).toBe(1);

    const alas = await comUsuario(ctxSetorAlas, async (c) =>
      c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(alas.rows[0].n)).toBe(1);

    const nir = await comUsuario(ctxNir, async (c) =>
      c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(nir.rows[0].n)).toBe(2);
  });

  it('Fila (camareira/carrinho) vê só reservas não encerradas', async () => {
    await comUsuario(ctxNir, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9103')]);
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '9104')])) as {
        id: string;
      };
      await chamar(c, 'cancelar_reserva', [r.id, 'teste']);
    });

    const cam = await comUsuario(ctxCamareira, async (c) =>
      c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(cam.rows[0].n)).toBe(1);

    const car = await comUsuario(ctxCarrinho, async (c) =>
      c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(car.rows[0].n)).toBe(1);
  });
});

describe('Acesso ao histórico (RF41)', () => {
  it('Setor não lê histórico; NIR lê', async () => {
    await comUsuario(ctxNir, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9105')]);
    });

    const setor = await comUsuario(ctxSetorPa, async (c) =>
      c.query('SELECT count(*) AS n FROM app.historico'),
    );
    expect(Number(setor.rows[0].n)).toBe(0);

    const nir = await comUsuario(ctxNir, async (c) =>
      c.query('SELECT count(*) AS n FROM app.historico'),
    );
    expect(Number(nir.rows[0].n)).toBeGreaterThan(0);
  });
});

describe('Acesso a execuções (matriz seção 7)', () => {
  it('Setor vê apenas execuções das reservas do seu setor', async () => {
    await comUsuario(ctxNir, async (c) => {
      const pa = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9106')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [pa.id, ids.leitos.L1, 'SUJO']);
      const alas = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '9107')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [alas.id, ids.leitos.L6, 'SUJO']);
    });

    await comUsuario(ctxCarrinho, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L6, ids.tokenColA]);
    });

    const pa = await comUsuario(ctxSetorPa, async (c) =>
      c.query('SELECT count(*) AS n FROM app.execucao'),
    );
    expect(Number(pa.rows[0].n)).toBe(0);

    const alas = await comUsuario(ctxSetorAlas, async (c) =>
      c.query('SELECT count(*) AS n FROM app.execucao'),
    );
    expect(Number(alas.rows[0].n)).toBe(1);
  });

  it('Setor não lê reservas sem contexto de setor', async () => {
    await comUsuario(ctxNir, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9108')]);
    });

    const semSetores = await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [] },
      async (c) => c.query('SELECT count(*) AS n FROM app.reserva'),
    );
    expect(Number(semSetores.rows[0].n)).toBe(0);
  });
});

describe('Cadastros e usuários (RF02, RF07-RF10)', () => {
  it('Só o Administrador salva setor', async () => {
    await comUsuario(ctxNir, async (c) => {
      await esperarErro(chamar(c, 'salvar_setor', [null, 'UTI C', '2500', true, true]), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });

    await comUsuario({ perfil: 'ADMIN', userId: ids.uNir }, async (c) => {
      await chamar(c, 'salvar_setor', [null, 'UTI C', '2500', true, true]);
      const res = await c.query("SELECT id FROM app.setor WHERE nome = 'UTI C'");
      expect(res.rows.length).toBe(1);
    });
  });

  it('Admin cria usuário de setor com vínculos e senha provisória', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    const novoId = (await comUsuario(admin, async (c) => {
      return (await chamar(c, 'salvar_usuario', [
        null,
        'Enfermagem CEMAI',
        'cemai@t.local',
        'SETOR',
        [ids.setorAlas],
        true,
        'hash-provisoria',
      ])) as string;
    })) as string;

    const vinculos = await ownerPool.query(
      'SELECT count(*) AS n FROM app.usuario_setor WHERE usuario_id = $1',
      [novoId],
    );
    expect(Number(vinculos.rows[0].n)).toBe(1);

    const usuario = await ownerPool.query('SELECT trocar_senha FROM app.usuario WHERE id = $1', [
      novoId,
    ]);
    expect(usuario.rows[0].trocar_senha).toBe(true);
  });

  it('E-mail duplicado é recusado', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await chamar(c, 'salvar_usuario', [null, 'A', 'dup@t.local', 'NIR', [], true, 'hash1']);
    });

    await comUsuario(admin, async (c) => {
      await esperarErro(
        chamar(c, 'salvar_usuario', [null, 'B', 'dup@t.local', 'NIR', [], true, 'hash2']),
        ['EMAIL_EM_USO'],
      );
    });
  });

  it('Usuário de setor exige ao menos um setor', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await esperarErro(
        chamar(c, 'salvar_usuario', [null, 'Sem setor', 'sem@t.local', 'SETOR', [], true, 'hash']),
        ['USUARIO_SETORES_OBRIGATORIO'],
      );
    });
  });

  it('Setor não cria usuários', async () => {
    await comUsuario(ctxSetorPa, async (c) => {
      await esperarErro(
        chamar(c, 'salvar_usuario', [null, 'X', 'x@t.local', 'ADMIN', [], true, 'hash']),
        ['PERFIL_SEM_PERMISSAO'],
      );
    });
  });

  it('Admin salva leito com normalização de identificação (HU10)', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await chamar(c, 'salvar_leito', [null, ids.setorPa, '301 a', 'Quarto', null, true]);
      const res = await c.query("SELECT id FROM app.leito WHERE identificacao = '301A'");
      expect(res.rows.length).toBe(1);
    });
  });

  it('Identificação duplicada é recusada (HU10)', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await chamar(c, 'salvar_leito', [null, ids.setorPa, '302 a', null, null, true]);
    });

    await comUsuario(admin, async (c) => {
      await esperarErro(
        chamar(c, 'salvar_leito', [null, ids.setorPa, '302a', 'Outro', null, true]),
        ['LEITO_DUPLICADO'],
      );
    });
  });

  it('Identificação vazia é recusada', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await esperarErro(chamar(c, 'salvar_leito', [null, ids.setorPa, '   ', null, null, true]), [
        'CAMPO_OBRIGATORIO',
      ]);
    });
  });

  it('Carrinho não salva leito', async () => {
    await comUsuario(ctxCarrinho, async (c) => {
      await esperarErro(chamar(c, 'salvar_leito', [null, ids.setorPa, '199Z', null, null, true]), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });
  });

  it('Reemissão de QR invalida o token anterior (RF12)', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await chamar(c, 'reemitir_qr_leito', [ids.leitos.L1]);
      const res = await c.query('SELECT qr_token FROM app.leito WHERE id = $1', [ids.leitos.L1]);
      expect(res.rows[0].qr_token).not.toBe(ids.tokens.L1);
    });

    await comUsuario(ctxCarrinho, async (c) => {
      await esperarErro(chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]), [
        'QR_INVALIDO',
      ]);
    });
  });
});

describe('Reemissão de crachá e senhas (RF03, RF04)', () => {
  it('Admin redefine senha e usuário troca no próximo login', async () => {
    const admin: Contexto = { perfil: 'ADMIN', userId: ids.uNir };
    await comUsuario(admin, async (c) => {
      await chamar(c, 'redefinir_senha_admin', [ids.uSetorPa, 'nova-hash']);
      const res = await c.query('SELECT trocar_senha FROM app.usuario WHERE id = $1', [
        ids.uSetorPa,
      ]);
      expect(res.rows[0].trocar_senha).toBe(true);
    });

    await comUsuario(ctxSetorPa, async (c) => {
      await chamar(c, 'trocar_senha_propria', ['hash-definitiva']);
      const res = await c.query('SELECT trocar_senha FROM app.usuario WHERE id = $1', [
        ids.uSetorPa,
      ]);
      expect(res.rows[0].trocar_senha).toBe(false);
    });
  });

  it('Usuário não redefine senha de terceiros', async () => {
    await comUsuario(ctxSetorPa, async (c) => {
      await esperarErro(chamar(c, 'redefinir_senha_admin', [ids.uNir, 'hash']), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });
  });
});

describe('Realtime (RNF03)', () => {
  it('Mudança de reserva emite notificação no canal hsc_realtime', async () => {
    const ouvinte = await ownerPool.connect();
    try {
      await ouvinte.query('LISTEN hsc_realtime');
      const notificacao = new Promise<Record<string, string>>((resolve) => {
        ouvinte.on('notification', (msg) => resolve(JSON.parse(msg.payload ?? '{}')));
      });

      await comUsuario(ctxNir, async (c) => {
        await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9200')]);
      });

      const payload = await Promise.race([
        notificacao,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('sem notificação')), 3000),
        ),
      ]);

      expect(payload.tabela).toBe('reserva');
      expect(payload.setor).toBe(ids.setorPa);
    } finally {
      await ouvinte.query('UNLISTEN *').catch(() => undefined);
      ouvinte.release();
    }
  });
});

describe('Sem contexto de sessão', () => {
  it('Chamada sem usuário identificado é recusada', async () => {
    await comUsuario({ perfil: null, userId: null }, async (c) => {
      await esperarErro(chamar(c, 'criar_reserva', [dadosReserva()]), ['CONTEXTO_AUSENTE']);
    });
  });

  it('UPDATE direto em reserva é bloqueado (mutação só via funções)', async () => {
    await comUsuario(ctxNir, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '9201')]);
      await esperarErro(c.query("UPDATE app.reserva SET estado = 'CANCELADA'"), [
        'permission denied',
        'permissão negada',
      ]);
    });
  });
});

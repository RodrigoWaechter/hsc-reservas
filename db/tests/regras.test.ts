import { beforeEach, describe, expect, it } from 'vitest';
import {
  chamar,
  checklistConforme,
  comUsuario,
  dadosReserva,
  esperarErro,
  ids,
  ownerPool,
  prepararBase,
} from './helpers';

beforeEach(() => prepararBase());

describe('Criar reserva (RF13-RF15)', () => {
  it('SETOR cria reserva no próprio setor e nasce "a triar"', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        const r = (await chamar(c, 'criar_reserva', [dadosReserva()])) as {
          id: string;
          reserva_aberta_id: string | null;
        };
        expect(r.id).toBeTruthy();
        expect(r.reserva_aberta_id).toBeNull();

        const res = await c.query(
          'SELECT estado, prioridade, setor_origem_id FROM app.reserva WHERE id = $1',
          [r.id],
        );
        expect(res.rows[0].estado).toBe('SEM_LEITO');
        expect(res.rows[0].prioridade).toBeNull();
      },
    );
  });

  it('SETOR não cria reserva para outro setor', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        await esperarErro(chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas)]), [
          'SEM_PERMISSAO_SETOR',
        ]);
      },
    );
  });

  it('NIR cria reserva para qualquer setor, inclusive Externo', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '777')])) as {
        id: string;
      };
      expect(r.id).toBeTruthy();
    });
  });

  it('Camareira e carrinho não criam reserva', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'criar_reserva', [dadosReserva()]), ['PERFIL_SEM_PERMISSAO']);
    });
  });

  it('Atendimento deve ser numérico', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        await esperarErro(chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '12A45')]), [
          'CAMPO_OBRIGATORIO',
        ]);
      },
    );
  });

  it('Data de nascimento não pode ser futura', async () => {
    const futuro = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        await esperarErro(
          chamar(c, 'criar_reserva', [{ ...dadosReserva(), data_nascimento: futuro }]),
          ['CAMPO_INVALIDO'],
        );
      },
    );
  });

  it('Avisa quando já existe reserva aberta para o mesmo atendimento (RF15)', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const a = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '999999')])) as {
        id: string;
      };
      const b = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '999999')])) as {
        reserva_aberta_id: string | null;
      };
      expect(b.reserva_aberta_id).toBe(a.id);
    });
  });

  it('Origem Externo aceita todos os campos vazios (RF15)', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [
        {
          setor_origem_id: ids.setorExterno,
          atendimento: null,
          nome_paciente: null,
          data_nascimento: null,
          sexo: null,
          tipo_leito_id: null,
          convenio_id: null,
          medico: null,
        },
      ])) as { id: string };
      expect(r.id).toBeTruthy();

      const res = await c.query(
        'SELECT atendimento, nome_paciente, sexo, tipo_leito_id, convenio_id, medico FROM app.reserva WHERE id = $1',
        [r.id],
      );
      const linha = res.rows[0];
      expect(linha.atendimento).toBeNull();
      expect(linha.nome_paciente).toBeNull();
      expect(linha.sexo).toBeNull();
      expect(linha.tipo_leito_id).toBeNull();
      expect(linha.convenio_id).toBeNull();
      expect(linha.medico).toBeNull();
    });
  });

  it('Origem Externo sem atendimento não dispara duplicidade', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const corpo = {
        setor_origem_id: ids.setorExterno,
        atendimento: null,
        nome_paciente: null,
        data_nascimento: null,
        sexo: null,
        tipo_leito_id: null,
        convenio_id: null,
        medico: null,
      };
      const a = (await chamar(c, 'criar_reserva', [corpo])) as { id: string };
      const b = (await chamar(c, 'criar_reserva', [corpo])) as { id: string };
      expect(a.id).not.toBe(b.id);
    });
  });

  it('Origem Externo valida o formato dos campos informados', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(
        chamar(c, 'criar_reserva', [
          { setor_origem_id: ids.setorExterno, atendimento: '12A', nome_paciente: 'João' },
        ]),
        ['CAMPO_INVALIDO'],
      );
    });
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const futuro = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      await esperarErro(
        chamar(c, 'criar_reserva', [
          { setor_origem_id: ids.setorExterno, data_nascimento: futuro },
        ]),
        ['CAMPO_INVALIDO'],
      );
    });
  });

  it('Origem interna continua exigindo os campos do RF15', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(
        chamar(c, 'criar_reserva', [
          {
            setor_origem_id: ids.setorPa,
            atendimento: null,
            nome_paciente: null,
            data_nascimento: null,
            sexo: null,
            tipo_leito_id: null,
            convenio_id: null,
            medico: null,
          },
        ]),
        ['CAMPO_OBRIGATORIO'],
      );
    });
  });
});

describe('Editar reserva (RN01)', () => {
  it('SETOR edita enquanto Sem leito', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        const r = (await chamar(c, 'criar_reserva', [dadosReserva()])) as { id: string };
        await chamar(c, 'editar_reserva', [r.id, { observacao: 'editado' }]);
      },
    );
  });

  it('SETOR não edita após leito definido', async () => {
    const r = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '555')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [criado.id, ids.leitos.L1, 'SUJO']);
      return criado.id;
    })) as string;

    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        await esperarErro(chamar(c, 'editar_reserva', [r, { observacao: 'x' }]), [
          'PERFIL_SEM_PERMISSAO',
        ]);
      },
    );
  });

  it('NIR edita reserva com leito definido', async () => {
    const r = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '556')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [criado.id, ids.leitos.L1, 'SUJO']);
      await chamar(c, 'editar_reserva', [criado.id, { observacao: 'ajuste do NIR' }]);
      return criado.id;
    })) as string;

    const res = await ownerPool.query('SELECT observacao FROM app.reserva WHERE id = $1', [r]);
    expect(res.rows[0].observacao).toBe('ajuste do NIR');
  });
});

describe('Prioridade (RN03)', () => {
  it('Só o NIR define prioridade', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        const r = (await chamar(c, 'criar_reserva', [dadosReserva()])) as { id: string };
        await esperarErro(chamar(c, 'definir_prioridade', [r.id, 1]), ['PERFIL_SEM_PERMISSAO']);
      },
    );
  });

  it('NIR define prioridade 1 a 3; 4 é inválido', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '111')])) as {
        id: string;
      };
      await chamar(c, 'definir_prioridade', [r.id, 1]);
      const res = await c.query('SELECT prioridade FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].prioridade).toBe(1);
      await esperarErro(chamar(c, 'definir_prioridade', [r.id, 4]), ['CAMPO_INVALIDO']);
    });
  });
});

describe('Associar leito (RN04-RN06)', () => {
  it('Leito Sujo: reserva segue para fila de limpeza', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '201')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L1, 'SUJO']);
      const res = await c.query('SELECT estado, leito_id FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].estado).toBe('LEITO_DEFINIDO');
      expect(res.rows[0].leito_id).toBe(ids.leitos.L1);
    });
  });

  it('Leito Limpo: vai direto para a fila de vestir', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '202')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L3, 'LIMPO']);
      const res = await c.query('SELECT estado FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].estado).toBe('LEITO_DEFINIDO');

      await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c2) => {
        const vestir = (await chamar(c2, 'iniciar_vestir', [ids.tokens.L3, ids.tokenCam])) as {
          leito_id: string;
        };
        expect(vestir.leito_id).toBe(ids.leitos.L3);
      });
    });
  });

  it('Leito Pronto: reserva fica Atendida na hora e leito volta para Sujo (RN16)', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '203')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L4, 'PRONTO']);
      const res = await c.query('SELECT estado FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].estado).toBe('ATENDIDA');
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L4]);
      expect(leito.rows[0].estado).toBe('SUJO');
    });
  });

  it('Sem confirmação de estado, bloqueia (RN06)', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '204')])) as {
        id: string;
      };
      await esperarErro(chamar(c, 'associar_leito', [r.id, ids.leitos.L1, null]), [
        'ESTADO_CONFIRMADO_OBRIGATORIO',
      ]);
    });
  });

  it('Bloqueia leito já associado a outra reserva aberta (RN05)', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const a = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '301')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [a.id, ids.leitos.L2, 'SUJO']);
      const b = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '302')])) as {
        id: string;
      };
      await esperarErro(chamar(c, 'associar_leito', [b.id, ids.leitos.L2, 'SUJO']), [
        'LEITO_COM_RESERVA_ABERTA',
      ]);
    });
  });

  it('Setor não associa leito', async () => {
    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        const r = (await chamar(c, 'criar_reserva', [dadosReserva()])) as { id: string };
        await esperarErro(chamar(c, 'associar_leito', [r.id, ids.leitos.L1, 'SUJO']), [
          'PERFIL_SEM_PERMISSAO',
        ]);
      },
    );
  });
});

describe('Reserva acompanha leito em higienização (RN06)', () => {
  it('Reserva sobre leito Em limpeza segue o andamento até o fim', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L5, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '401')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L5, null]);
      const res = await c.query('SELECT estado FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].estado).toBe('LEITO_DEFINIDO');
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L5, ids.tokenColA, 'LEITO']);
    });

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L5, ids.tokenCam]);
      await chamar(c, 'finalizar_vestir', [ids.tokens.L5, ids.tokenCam, await checklistConforme()]);
    });

    const res = await ownerPool.query("SELECT estado FROM app.reserva WHERE atendimento = '401'");
    expect(res.rows[0].estado).toBe('ATENDIDA');
  });
});

describe('Trocar leito (RN07)', () => {
  it('Exige motivo', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '501')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L1, 'SUJO']);
      await esperarErro(chamar(c, 'trocar_leito', [r.id, ids.leitos.L2, null, 'SUJO']), [
        'MOTIVO_OBRIGATORIO',
      ]);
    });
  });

  it('Troca: leito antigo mantém estado e execução em andamento vira sem demanda', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '502')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L1, 'SUJO']);
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await ownerPool.query("SELECT id FROM app.reserva WHERE atendimento = '502'"))
        .rows[0].id as string;
      await chamar(c, 'trocar_leito', [r, ids.leitos.L2, 'Paciente mudou de ala', 'SUJO']);

      const exec = await c.query(
        'SELECT reserva_id FROM app.execucao WHERE leito_id = $1 AND fim_em IS NULL',
        [ids.leitos.L1],
      );
      expect(exec.rows[0].reserva_id).toBeNull();

      const leitoAntigo = await c.query('SELECT estado FROM app.leito WHERE id = $1', [
        ids.leitos.L1,
      ]);
      expect(leitoAntigo.rows[0].estado).toBe('EM_LIMPEZA');

      const reserva = await c.query('SELECT leito_id FROM app.reserva WHERE id = $1', [r]);
      expect(reserva.rows[0].leito_id).toBe(ids.leitos.L2);
    });
  });
});

describe('Cancelar reserva (RN02)', () => {
  it('Exige motivo e só o NIR cancela', async () => {
    const r = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      return (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '601')])) as {
        id: string;
      };
    })) as { id: string };

    await comUsuario(
      { perfil: 'SETOR', userId: ids.uSetorPa, setores: [ids.setorPa] },
      async (c) => {
        await esperarErro(chamar(c, 'cancelar_reserva', [r.id, 'desistência']), [
          'PERFIL_SEM_PERMISSAO',
        ]);
      },
    );

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'cancelar_reserva', [r.id, null]), ['MOTIVO_OBRIGATORIO']);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'cancelar_reserva', [r.id, 'Paciente foi para casa']);
      const res = await c.query('SELECT estado FROM app.reserva WHERE id = $1', [r.id]);
      expect(res.rows[0].estado).toBe('CANCELADA');
    });
  });

  it('Cancelamento devolve o leito para novas reservas, mantendo o estado dele', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '602')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L1, 'SUJO']);
      await chamar(c, 'cancelar_reserva', [r.id, 'mudança de planos']);

      const novo = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '603')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [novo.id, ids.leitos.L1, 'SUJO']);
      expect(novo.id).toBeTruthy();
    });
  });
});

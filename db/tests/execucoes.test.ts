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

describe('Limpeza (RF33-RF34, RN08-RN12)', () => {
  it('Token de leito inválido é recusado (RF40)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_limpeza', ['token-invalido', ids.tokenColA]), [
        'QR_INVALIDO',
      ]);
    });
  });

  it('Token de crachá inválido é recusado (RF40)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_limpeza', [ids.tokens.L1, 'token-invalido']), [
        'QR_INVALIDO',
      ]);
    });
  });

  it('Início em leito já Limpo pede confirmação (RN12)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const r = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L3, ids.tokenColA])) as {
        pedir_confirmacao: boolean;
      };
      expect(r.pedir_confirmacao).toBe(true);

      const contagem = await c.query('SELECT count(*) FROM app.execucao WHERE leito_id = $1', [
        ids.leitos.L3,
      ]);
      expect(Number(contagem.rows[0].count)).toBe(0);

      await chamar(c, 'iniciar_limpeza', [ids.tokens.L3, ids.tokenColA, true]);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L3]);
      expect(leito.rows[0].estado).toBe('EM_LIMPEZA');
    });
  });

  it('Fim sem início é recusado (RN11)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColA, 'LEITO']), [
        'ETAPA_FORA_DE_ORDEM',
      ]);
    });
  });

  it('Fim por outra colaboradora é recusado (RN11)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColB, 'LEITO']), [
        'OPERADORA_DIFERENTE',
      ]);
    });
  });

  it('Fim exige o tipo de limpeza (RN09)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L2, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L2, ids.tokenColA, null]), [
        'TIPO_LIMPEZA_OBRIGATORIO',
      ]);
    });
  });

  it('Fim com tipo encerra com leito Limpo', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L2, ids.tokenColA]);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L2, ids.tokenColA, 'TERMINAL_COMPLETA']);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L2]);
      expect(leito.rows[0].estado).toBe('LIMPO');
    });
  });

  it('Limpeza sem demanda funciona em leito sem reserva (RN08)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const inicio = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA])) as {
        reserva_id: string | null;
      };
      expect(inicio.reserva_id).toBeNull();
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColA, 'LEITO']);
    });
    const exec = await ownerPool.query(
      'SELECT reserva_id FROM app.execucao WHERE leito_id = $1 AND fim_em IS NOT NULL',
      [ids.leitos.L1],
    );
    expect(exec.rows[0].reserva_id).toBeNull();
  });

  it('Entrada manual é registrada (RF37)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const inicio = (await chamar(c, 'iniciar_limpeza', ['101E', ids.tokenColA, false, true])) as {
        leito_id: string;
      };
      expect(inicio.leito_id).toBe(ids.leitos.L5);
    });
    const exec = await ownerPool.query(
      'SELECT entrada_manual FROM app.execucao WHERE leito_id = $1 AND fim_em IS NULL',
      [ids.leitos.L5],
    );
    expect(exec.rows[0].entrada_manual).toBe(true);
  });

  it('Leitura do leito por identificação normalizada (ex.: "101 a")', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const inicio = (await chamar(c, 'iniciar_limpeza', ['101 A', ids.tokenColA])) as {
        leito_id: string;
      };
      expect(inicio.leito_id).toBe(ids.leitos.L1);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColA, 'LEITO']);
    });
  });
});

describe('Vestir (RF35-RF36, HU08)', () => {
  it('Vestir exige leito Limpo', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_vestir', [ids.tokens.L1, ids.tokenCam]), [
        'LEITO_NAO_LIMPO',
      ]);
    });
  });

  it('Fim sem reserva deixa leito Pronto (antecipado)', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L3, ids.tokenCam]);
      await chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam, await checklistConforme()]);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L3]);
      expect(leito.rows[0].estado).toBe('PRONTO');
    });
  });
});

describe('Fluxo completo com reserva (HU01-HU08)', () => {
  it('Pedido → leito Sujo → limpeza → vestir → Atendida, com leito devolvido a Sujo', async () => {
    const reservaId = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '701')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L6, 'SUJO']);
      return r.id;
    })) as string;

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const inicio = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L6, ids.tokenColB])) as {
        reserva_id: string;
      };
      expect(inicio.reserva_id).toBe(reservaId);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L6, ids.tokenColB, 'LEITO']);
    });

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L6, ids.tokenCam]);
      await chamar(c, 'finalizar_vestir', [ids.tokens.L6, ids.tokenCam, await checklistConforme()]);
    });

    const res = await ownerPool.query('SELECT estado FROM app.reserva WHERE id = $1', [reservaId]);
    expect(res.rows[0].estado).toBe('ATENDIDA');
    const leito = await ownerPool.query('SELECT estado FROM app.leito WHERE id = $1', [
      ids.leitos.L6,
    ]);
    expect(leito.rows[0].estado).toBe('SUJO');

    const hist = await ownerPool.query(
      "SELECT acao FROM app.historico WHERE entidade = 'LEITO' AND entidade_id = $1 ORDER BY id",
      [ids.leitos.L6],
    );
    const acoes = hist.rows.map((r) => r.acao);
    expect(acoes).toContain('INICIO_LIMPEZA');
    expect(acoes).toContain('FIM_LIMPEZA');
    expect(acoes).toContain('INICIO_VESTIR');
    expect(acoes).toContain('FIM_VESTIR');
    expect(acoes).toContain('ENCERRADO_POR_RESERVA_ATENDIDA');
  });
});

describe('Correção pelo NIR (RN11)', () => {
  it('NIR fecha etapa aberta com motivo; carrinho não corrigi', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]);
    });

    const execId = (
      await ownerPool.query('SELECT id FROM app.execucao WHERE leito_id = $1 AND fim_em IS NULL', [
        ids.leitos.L1,
      ])
    ).rows[0].id as string;

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'corrigir_fim_execucao', [execId, 'LEITO', 'correção']), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'corrigir_fim_execucao', [execId, 'LEITO', null]), [
        'MOTIVO_OBRIGATORIO',
      ]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'corrigir_fim_execucao', [execId, 'LEITO', 'carrinho travou']);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L1]);
      expect(leito.rows[0].estado).toBe('LIMPO');
    });
  });
});

describe('Ajuste manual de estado (RF29)', () => {
  it('Só o NIR ajusta, com motivo; PRONTO com reserva aberta atende a reserva', async () => {
    const reservaId = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '801')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [criado.id, ids.leitos.L1, 'SUJO']);
      return criado.id;
    })) as string;

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'ajustar_estado_leito', [ids.leitos.L1, 'LIMPO', 'x']), [
        'PERFIL_SEM_PERMISSAO',
      ]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'ajustar_estado_leito', [ids.leitos.L1, 'LIMPO', null]), [
        'MOTIVO_OBRIGATORIO',
      ]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'ajustar_estado_leito', [
        ids.leitos.L1,
        'PRONTO',
        'leito estava limpo conforme MV',
      ]);
      const reserva = await c.query('SELECT estado FROM app.reserva WHERE id = $1', [reservaId]);
      expect(reserva.rows[0].estado).toBe('ATENDIDA');
    });
  });
});

describe('Histórico (RN13)', () => {
  it('Histórico não pode ser alterado', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva()]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(c.query("UPDATE app.historico SET acao = 'x'"), [
        'permission denied',
        'permissão negada',
      ]);
    });
  });

  it('Histórico não pode ser apagado', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva()]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(c.query('DELETE FROM app.historico'), [
        'permission denied',
        'permissão negada',
      ]);
    });
  });

  it('Cada mudança de estado grava data/hora, usuário, anterior e novo', async () => {
    const reservaId = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '802')])) as {
        id: string;
      };
      await chamar(c, 'associar_leito', [criado.id, ids.leitos.L1, 'SUJO']);
      return criado.id;
    })) as string;

    const hist = await ownerPool.query(
      "SELECT acao, estado_anterior, estado_novo, usuario_id, ocorrido_em FROM app.historico WHERE entidade = 'RESERVA' AND entidade_id = $1 ORDER BY id",
      [reservaId],
    );
    const linhas = hist.rows;
    expect(linhas.length).toBeGreaterThanOrEqual(2);
    expect(linhas[0].acao).toBe('CRIADA');
    expect(linhas[1].acao).toBe('LEITO_ASSOCIADO');
    expect(linhas[1].estado_novo).toBe('LEITO_DEFINIDO');
    expect(linhas[1].usuario_id).toBe(ids.uNir);
    expect(linhas[1].ocorrido_em).toBeTruthy();
  });
});

describe('Checklist da camareira ao entregar o leito (FRM.8.22.02.003/004)', () => {
  async function vestirAberto(leitoToken: string): Promise<void> {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [leitoToken, ids.tokenCam]);
    });
  }

  it('Fim do vestir sem checklist é recusado', async () => {
    await vestirAberto(ids.tokens.L3);
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam, null]), [
        'CHECKLIST_OBRIGATORIO',
      ]);
    });
  });

  it('Checklist com item faltando ou repetido é recusado', async () => {
    await vestirAberto(ids.tokens.L3);
    const completo = await checklistConforme();
    const faltando = { respostas: completo.respostas.slice(1) };
    const repetido = { respostas: [...completo.respostas.slice(1), completo.respostas[1]] };
    const semResposta = {
      respostas: completo.respostas.map((r, i) => (i === 0 ? { ordem: r.ordem } : r)),
    };
    for (const ck of [faltando, repetido, semResposta]) {
      await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
        await esperarErro(chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam, ck]), [
          'CHECKLIST_INCOMPLETO',
        ]);
      });
    }
    const leito = await ownerPool.query('SELECT estado FROM app.leito WHERE id = $1', [
      ids.leitos.L3,
    ]);
    expect(leito.rows[0].estado).toBe('EM_ARRUMACAO');
  });

  it('Limpeza de leito usa o FRM.8.22.02.004 (15 itens)', async () => {
    await vestirAberto(ids.tokens.L3);
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      const ck = (await chamar(c, 'checklist_do_vestir', [ids.tokens.L3])) as {
        modelo: string;
        codigo_documento: string;
        itens: unknown[];
      };
      expect(ck.modelo).toBe('LEITO');
      expect(ck.codigo_documento).toBe('FRM.8.22.02.004');
      expect(ck.itens).toHaveLength(15);
    });
  });

  it('Limpeza terminal usa o FRM.8.22.02.003 e grava as respostas', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L2, ids.tokenColA]);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L2, ids.tokenColA, 'TERMINAL_COMPLETA']);
    });
    await vestirAberto(ids.tokens.L2);

    const ck = await checklistConforme('TERMINAL');
    expect(ck.respostas).toHaveLength(29);
    ck.respostas[22] = {
      ordem: ck.respostas[22].ordem,
      conforme: false,
      manutencao: true,
      observacao: 'Descarga com vazamento',
    };

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      const modelo = (await chamar(c, 'checklist_do_vestir', [ids.tokens.L2])) as {
        modelo: string;
      };
      expect(modelo.modelo).toBe('TERMINAL');
      const r = (await chamar(c, 'finalizar_vestir', [ids.tokens.L2, ids.tokenCam, ck])) as {
        nao_conformes: number;
        manutencao: number;
      };
      expect(r.nao_conformes).toBe(1);
      expect(r.manutencao).toBe(1);
    });

    const salvo = await ownerPool.query(
      `SELECT k.codigo_documento, k.preenchido_por, r.descricao, r.observacao
       FROM app.checklist k JOIN app.checklist_resposta r ON r.checklist_id = k.id
       WHERE r.manutencao`,
    );
    expect(salvo.rows).toHaveLength(1);
    expect(salvo.rows[0].codigo_documento).toBe('FRM.8.22.02.003');
    expect(salvo.rows[0].preenchido_por).toBe(ids.uCamareira);
    expect(salvo.rows[0].descricao).toBe('Vaso está limpo e descarga funciona');
    expect(salvo.rows[0].observacao).toBe('Descarga com vazamento');
    const leito = await ownerPool.query('SELECT estado FROM app.leito WHERE id = $1', [
      ids.leitos.L2,
    ]);
    expect(leito.rows[0].estado).toBe('PRONTO');
  });
});

describe('Camareira identificada pelo crachá (como a higienização)', () => {
  it('Vestir exige crachá de camareira; crachá de higienizadora é recusado', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_vestir', [ids.tokens.L3, ids.tokenColA]), [
        'CRACHA_OUTRA_FUNCAO',
      ]);
    });
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_vestir', [ids.tokens.L3, 'qualquer']), ['QR_INVALIDO']);
    });
  });

  it('Carrinho recusa crachá de camareira', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenCam]), [
        'CRACHA_OUTRA_FUNCAO',
      ]);
    });
  });

  it('Só a camareira que iniciou finaliza, e o checklist fica com o nome dela (RN11)', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L3, ids.tokenCam]);
    });
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(
        chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam2, await checklistConforme()]),
        ['OPERADORA_DIFERENTE'],
      );
    });
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'finalizar_vestir', [ids.tokens.L3, ids.tokenCam, await checklistConforme()]);
    });
    const r = await ownerPool.query(
      `SELECT e.inicio_colaborador_id, e.fim_colaborador_id, k.preenchido_colaborador_id
       FROM app.execucao e JOIN app.checklist k ON k.execucao_id = e.id
       WHERE e.leito_id = $1 AND e.etapa = 'VESTIR'`,
      [ids.leitos.L3],
    );
    expect(r.rows[0]).toEqual({
      inicio_colaborador_id: ids.colCam,
      fim_colaborador_id: ids.colCam,
      preenchido_colaborador_id: ids.colCam,
    });
  });
});

describe('Metas de tempo configuráveis', () => {
  it('Gestão da higienização altera a meta e fica no histórico', async () => {
    await comUsuario({ perfil: 'GESTAO_HIGIENIZACAO', userId: ids.uGestao }, async (c) => {
      await chamar(c, 'salvar_meta_tempo', ['TERMINAL_COMPLETA', 90, 30]);
    });
    const m = await ownerPool.query(
      "SELECT minutos_limpeza, minutos_vestir, atualizado_por FROM app.meta_tempo WHERE tipo_limpeza = 'TERMINAL_COMPLETA'",
    );
    expect(m.rows[0]).toEqual({
      minutos_limpeza: 90,
      minutos_vestir: 30,
      atualizado_por: ids.uGestao,
    });
    const h = await ownerPool.query(
      "SELECT count(*)::int AS n FROM app.historico WHERE acao = 'META_TEMPO_SALVA'",
    );
    expect(h.rows[0].n).toBe(1);
  });

  it('Meta inválida é recusada', async () => {
    await comUsuario({ perfil: 'ADMIN', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'salvar_meta_tempo', ['LEITO', 0, 30]), ['META_INVALIDA']);
    });
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import {
  chamar,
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
      await esperarErro(chamar(c, 'iniciar_limpeza', ['token-invalido', ids.tokenColA]), ['QR_INVALIDO']);
    });
  });

  it('Token de crachá inválido é recusado (RF40)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_limpeza', [ids.tokens.L1, 'token-invalido']), ['QR_INVALIDO']);
    });
  });

  it('Início em leito já Limpo pede confirmação (RN12)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const r = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L3, ids.tokenColA])) as {
        pedir_confirmacao: boolean;
      };
      expect(r.pedir_confirmacao).toBe(true);

      const contagem = await c.query(
        'SELECT count(*) FROM app.execucao WHERE leito_id = $1',
        [ids.leitos.L3],
      );
      expect(Number(contagem.rows[0].count)).toBe(0);

      await chamar(c, 'iniciar_limpeza', [ids.tokens.L3, ids.tokenColA, true]);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L3]);
      expect(leito.rows[0].estado).toBe('EM_LIMPEZA');
    });
  });

  it('Fim sem início é recusado (RN11)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColA, 'LEITO']), ['ETAPA_FORA_DE_ORDEM']);
    });
  });

  it('Fim por outra colaboradora é recusado (RN11)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColB, 'LEITO']), ['OPERADORA_DIFERENTE']);
    });
  });

  it('Fim exige o tipo de limpeza (RN09)', async () => {
    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L2, ids.tokenColA]);
    });

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'finalizar_limpeza', [ids.tokens.L2, ids.tokenColA, null]), ['TIPO_LIMPEZA_OBRIGATORIO']);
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
      const inicio = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA])) as { reserva_id: string | null };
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
      const inicio = (await chamar(c, 'iniciar_limpeza', ['101E', ids.tokenColA, false, true])) as { leito_id: string };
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
      const inicio = (await chamar(c, 'iniciar_limpeza', ['101 A', ids.tokenColA])) as { leito_id: string };
      expect(inicio.leito_id).toBe(ids.leitos.L1);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L1, ids.tokenColA, 'LEITO']);
    });
  });
});

describe('Vestir (RF35-RF36, HU08)', () => {
  it('Vestir exige leito Limpo', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'iniciar_vestir', [ids.tokens.L1]), ['LEITO_NAO_LIMPO']);
    });
  });

  it('Fim sem reserva deixa leito Pronto (antecipado)', async () => {
    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L3]);
      await chamar(c, 'finalizar_vestir', [ids.tokens.L3]);
      const leito = await c.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L3]);
      expect(leito.rows[0].estado).toBe('PRONTO');
    });
  });
});

describe('Fluxo completo com reserva (HU01-HU08)', () => {
  it('Pedido → leito Sujo → limpeza → vestir → Atendida, com leito devolvido a Sujo', async () => {
    const reservaId = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const r = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorAlas, '701')])) as { id: string };
      await chamar(c, 'associar_leito', [r.id, ids.leitos.L6, 'SUJO']);
      return r.id;
    })) as string;

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      const inicio = (await chamar(c, 'iniciar_limpeza', [ids.tokens.L6, ids.tokenColB])) as { reserva_id: string };
      expect(inicio.reserva_id).toBe(reservaId);
      await chamar(c, 'finalizar_limpeza', [ids.tokens.L6, ids.tokenColB, 'LEITO']);
    });

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await chamar(c, 'iniciar_vestir', [ids.tokens.L6]);
      await chamar(c, 'finalizar_vestir', [ids.tokens.L6]);
    });

    const res = await ownerPool.query('SELECT estado FROM app.reserva WHERE id = $1', [reservaId]);
    expect(res.rows[0].estado).toBe('ATENDIDA');
    const leito = await ownerPool.query('SELECT estado FROM app.leito WHERE id = $1', [ids.leitos.L6]);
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

    const execId = (await ownerPool.query(
      'SELECT id FROM app.execucao WHERE leito_id = $1 AND fim_em IS NULL',
      [ids.leitos.L1],
    )).rows[0].id as string;

    await comUsuario({ perfil: 'HIGIENIZACAO', userId: ids.uCarrinho }, async (c) => {
      await esperarErro(chamar(c, 'corrigir_fim_execucao', [execId, 'LEITO', 'correção']), ['PERFIL_SEM_PERMISSAO']);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'corrigir_fim_execucao', [execId, 'LEITO', null]), ['MOTIVO_OBRIGATORIO']);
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
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '801')])) as { id: string };
      await chamar(c, 'associar_leito', [criado.id, ids.leitos.L1, 'SUJO']);
      return criado.id;
    })) as string;

    await comUsuario({ perfil: 'CAMAREIRA', userId: ids.uCamareira }, async (c) => {
      await esperarErro(chamar(c, 'ajustar_estado_leito', [ids.leitos.L1, 'LIMPO', 'x']), ['PERFIL_SEM_PERMISSAO']);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(chamar(c, 'ajustar_estado_leito', [ids.leitos.L1, 'LIMPO', null]), ['MOTIVO_OBRIGATORIO']);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'ajustar_estado_leito', [ids.leitos.L1, 'PRONTO', 'leito estava limpo conforme MV']);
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
      await esperarErro(c.query("UPDATE app.historico SET acao = 'x'"), ['permission denied', 'permissão negada']);
    });
  });

  it('Histórico não pode ser apagado', async () => {
    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await chamar(c, 'criar_reserva', [dadosReserva()]);
    });

    await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      await esperarErro(c.query('DELETE FROM app.historico'), ['permission denied', 'permissão negada']);
    });
  });

  it('Cada mudança de estado grava data/hora, usuário, anterior e novo', async () => {
    const reservaId = (await comUsuario({ perfil: 'NIR', userId: ids.uNir }, async (c) => {
      const criado = (await chamar(c, 'criar_reserva', [dadosReserva(ids.setorPa, '802')])) as { id: string };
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

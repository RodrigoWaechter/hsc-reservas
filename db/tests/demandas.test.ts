import { beforeEach, describe, expect, it } from 'vitest';
import { chamar, comUsuario, esperarErro, ids, ownerPool, prepararBase } from './helpers';

beforeEach(() => prepararBase());

const camareira = { perfil: 'CAMAREIRA' as const, userId: ids.uCamareira };
const carrinho = { perfil: 'HIGIENIZACAO' as const, userId: ids.uCarrinho };

async function abertas(leitoId: string): Promise<{ etapa: string; carrinho_id: string | null }[]> {
  const res = await ownerPool.query(
    'SELECT etapa::text, carrinho_id FROM app.demanda WHERE leito_id = $1 AND encerrada_em IS NULL',
    [leitoId],
  );
  return res.rows;
}

describe('Demandas da camareira', () => {
  it('designa leito sujo para o carrinho e encerra a demanda quando a limpeza começa', async () => {
    await comUsuario(camareira, async (c) => {
      await chamar(c, 'designar_limpeza', [ids.leitos.L1, ids.uCarrinho, ids.tokenCam]);
    });
    expect(await abertas(ids.leitos.L1)).toEqual([
      { etapa: 'LIMPEZA', carrinho_id: ids.uCarrinho },
    ]);

    await comUsuario(carrinho, async (c) => {
      const visiveis = await c.query('SELECT leito_id FROM app.demanda');
      expect(visiveis.rows).toHaveLength(1);
      await chamar(c, 'iniciar_limpeza', [ids.tokens.L1, ids.tokenColA]);
    });
    expect(await abertas(ids.leitos.L1)).toEqual([]);
    const encerrada = await ownerPool.query(
      `SELECT d.encerramento, d.encerrada_em = e.inicio_em AS mesmo_horario
       FROM app.demanda d JOIN app.execucao e ON e.id = d.execucao_id WHERE d.leito_id = $1`,
      [ids.leitos.L1],
    );
    expect(encerrada.rows).toEqual([{ encerramento: 'INICIADA', mesmo_horario: true }]);
  });

  it('recusa leito que não está sujo e usuário que não é carrinho', async () => {
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'designar_limpeza', [ids.leitos.L3, ids.uCarrinho, ids.tokenCam]), [
        'LEITO_NAO_SUJO',
      ]),
    );
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'designar_limpeza', [ids.leitos.L1, ids.uNir, ids.tokenCam]), [
        'CARRINHO_INVALIDO',
      ]),
    );
  });

  it('só uma camareira assume o vestir, e só ela libera', async () => {
    const id = (await comUsuario(camareira, (c) =>
      chamar(c, 'assumir_vestir', [ids.leitos.L3, ids.tokenCam]),
    )) as string;
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'assumir_vestir', [ids.leitos.L3, ids.tokenCam2]), [
        'DEMANDA_DE_OUTRA',
      ]),
    );
    await comUsuario(camareira, (c) =>
      esperarErro(chamar(c, 'cancelar_demanda', [id, ids.tokenCam2]), ['OPERADORA_DIFERENTE']),
    );
    await comUsuario(camareira, (c) => chamar(c, 'cancelar_demanda', [id, ids.tokenCam]));
    expect(await abertas(ids.leitos.L3)).toEqual([]);
  });

  it('carrinho não designa nem assume', async () => {
    await comUsuario(carrinho, (c) =>
      esperarErro(chamar(c, 'designar_limpeza', [ids.leitos.L1, ids.uCarrinho, ids.tokenColA]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
    await comUsuario(carrinho, (c) =>
      esperarErro(chamar(c, 'assumir_vestir', [ids.leitos.L3, ids.tokenColA]), [
        'PERFIL_SEM_PERMISSAO',
      ]),
    );
  });
});

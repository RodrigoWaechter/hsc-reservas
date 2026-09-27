import { describe, expect, it } from 'vitest';
import { normalizarCodigo, resolverAcaoCarrinho } from '../src/lib/logica-carrinho';
import type { ExecucaoAberta } from '../src/lib/tipos';

const CRACHA = 'colab-1';

function execucao(dados: Partial<ExecucaoAberta> = {}): ExecucaoAberta {
  return {
    id: 'exec-1',
    leito_id: 'leito-1',
    leito: '405B',
    leitoToken: 'token-1',
    reserva_id: null,
    atendimento: null,
    nome_paciente: null,
    etapa: 'LIMPEZA',
    tipo_limpeza: null,
    inicio_em: '2026-09-27T10:00:00Z',
    fim_em: null,
    inicio_por: 'usuario-1',
    inicio_por_nome: null,
    inicio_colaborador_id: CRACHA,
    colaboradora: 'Maria da Silva',
    entrada_manual: false,
    ...dados,
  };
}

describe('resolverAcaoCarrinho (RF33/RF34, RN11)', () => {
  it('leito sem execução aberta inicia a limpeza', () => {
    expect(resolverAcaoCarrinho(null, CRACHA)).toEqual({ tipo: 'iniciar' });
  });

  it('limpeza aberta pela própria colaboradora vai para o fim com tipo (RN11)', () => {
    const acao = resolverAcaoCarrinho(execucao(), CRACHA);
    expect(acao).toEqual({ tipo: 'finalizar', execucaoId: 'exec-1' });
  });

  it('limpeza aberta por outra colaboradora é bloqueada (RN11)', () => {
    const acao = resolverAcaoCarrinho(execucao({ inicio_colaborador_id: 'colab-2' }), CRACHA);
    expect(acao.tipo).toBe('outro_operador');
    expect(acao.mensagem).toContain('RN11');
  });

  it('vestir em andamento pede aguardar a camareira', () => {
    const acao = resolverAcaoCarrinho(execucao({ etapa: 'VESTIR', inicio_colaborador_id: null }), CRACHA);
    expect(acao.tipo).toBe('aguardar');
  });
});

describe('normalizarCodigo (RF37)', () => {
  it('remove espaços e padroniza maiúsculas', () => {
    expect(normalizarCodigo(' 405 b ')).toBe('405B');
    expect(normalizarCodigo('pa-01')).toBe('PA-01');
  });
});

import { describe, expect, it } from 'vitest';
import { ordenarLeitos } from '../src/lib/logica-situacao';
import type { SituacaoLeito } from '../src/lib/tipos';

function leito(nome: string, extra: Partial<SituacaoLeito> = {}): SituacaoLeito {
  return {
    leito_id: nome,
    leito: nome,
    setor_id: 's',
    setor: 'Alas',
    descricao_acomodacao: null,
    estado: 'SUJO',
    estado_atualizado_em: null,
    reserva_id: null,
    prioridade: null,
    isolamento: null,
    reserva_observacao: null,
    tipo_leito: null,
    convenio: null,
    origem: null,
    etapa_aberta: null,
    etapa_inicio_em: null,
    etapa_responsavel: null,
    ultima_limpeza_tipo: null,
    ...extra,
  };
}

describe('Situação dos leitos (lista das camareiras)', () => {
  it('reservados primeiro, pela prioridade; depois quem espera há mais tempo', () => {
    const lista = [
      leito('A', { estado_atualizado_em: '2026-10-31T10:00:00Z' }),
      leito('B', { estado_atualizado_em: '2026-10-31T09:00:00Z' }),
      leito('C', { reserva_id: 'r1' }),
      leito('D', { reserva_id: 'r2', prioridade: 2 }),
      leito('E', { reserva_id: 'r3', prioridade: 1 }),
    ].sort(ordenarLeitos);
    expect(lista.map((l) => l.leito)).toEqual(['E', 'D', 'C', 'B', 'A']);
  });
});

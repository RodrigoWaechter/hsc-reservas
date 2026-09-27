import { describe, expect, it } from 'vitest';
import { agruparPainel, filtrarReservas, type FiltroEstado, type FiltroPeriodo } from '../src/lib/logica-reservas';
import { formatarDecorrido } from '../src/lib/decorrido';
import type { Reserva } from '../src/lib/tipos';

const AGORA = new Date('2026-09-27T12:00:00Z');

let sequencia = 0;

function reserva(dados: Partial<Reserva> = {}): Reserva {
  sequencia += 1;
  return {
    id: `00000000-0000-4000-8000-0000000000${String(sequencia).padStart(2, '0')}`,
    criado_em: new Date(AGORA.getTime() - 60 * 60 * 1000).toISOString(),
    atendimento: String(1000 + sequencia),
    nome_paciente: `Paciente ${sequencia}`,
    data_nascimento: '1990-01-01',
    sexo: 'M',
    setor_origem_id: '00000000-0000-4000-8000-000000000099',
    setor_origem: 'Clínica Médica',
    tipo_leito_id: '00000000-0000-4000-8000-000000000098',
    tipo_leito: 'CLM',
    convenio_id: '00000000-0000-4000-8000-000000000097',
    convenio: 'SUS',
    medico: 'Dra. Ana',
    isolamento: null,
    observacao: null,
    prioridade: null,
    estado: 'SEM_LEITO',
    leito_id: null,
    leito: null,
    criado_por: '00000000-0000-4000-8000-000000000001',
    criado_por_nome: 'Usuário Teste',
    leito_associado_em: null,
    atendida_em: null,
    cancelada_em: null,
    motivo_cancelamento: null,
    ...dados,
  };
}

describe('formatarDecorrido', () => {
  it('formata minutos, horas e dias', () => {
    const base = '2026-09-27T11:59:00Z';
    expect(formatarDecorrido(base, AGORA)).toBe('1 min');
    expect(formatarDecorrido('2026-09-27T09:00:00Z', AGORA)).toBe('3h 0min');
    expect(formatarDecorrido('2026-09-25T11:00:00Z', AGORA)).toBe('2d 1h');
  });

  it('vazio ou futuro vira "agora"', () => {
    expect(formatarDecorrido(null, AGORA)).toBe('');
    expect(formatarDecorrido('2026-09-27T13:00:00Z', AGORA)).toBe('agora');
  });
});

describe('agruparPainel (RF20)', () => {
  it('separa a triar, com prioridade, definidas e encerradas', () => {
    const grupos = agruparPainel(
      [
        reserva({ prioridade: 2 }),
        reserva({ prioridade: null }),
        reserva({ estado: 'LEITO_DEFINIDO', leito_id: 'x', leito: '201' }),
        reserva({ estado: 'ATENDIDA', atendida_em: AGORA.toISOString() }),
        reserva({ estado: 'CANCELADA', cancelada_em: AGORA.toISOString(), motivo_cancelamento: 'alta' }),
        reserva({ estado: 'ATENDIDA', atendida_em: new Date(AGORA.getTime() - 48 * 3600 * 1000).toISOString() }),
        reserva({ estado: 'CANCELADA', cancelada_em: new Date(AGORA.getTime() - 48 * 3600 * 1000).toISOString() }),
      ],
      AGORA,
    );

    const porId = Object.fromEntries(grupos.map((g) => [g.id, g]));
    expect(porId.A_TRIAR.reservas).toHaveLength(1);
    expect(porId.A_TRIAR.destaque).toBe(true);
    expect(porId.AGUARDANDO.reservas).toHaveLength(1);
    expect(porId.LEITO_DEFINIDO.reservas).toHaveLength(1);
    expect(porId.ATENDIDAS.reservas).toHaveLength(1);
    expect(porId.CANCELADAS.reservas).toHaveLength(1);
  });

  it('ordena por prioridade e, em empate, pelo mais antigo primeiro', () => {
    const antiga = reserva({ prioridade: 1, criado_em: new Date(AGORA.getTime() - 5 * 3600 * 1000).toISOString() });
    const nova = reserva({ prioridade: 1, criado_em: AGORA.toISOString() });
    const p3 = reserva({ prioridade: 3 });

    const grupos = agruparPainel([p3, nova, antiga], AGORA);
    const aguardando = grupos.find((g) => g.id === 'AGUARDANDO')?.reservas ?? [];
    expect(aguardando.map((r) => r.id)).toEqual([antiga.id, nova.id, p3.id]);
  });
});

describe('filtrarReservas (RF19)', () => {
  const hoje = reserva({ criado_em: AGORA.toISOString() });
  const ontem = reserva({ criado_em: new Date(AGORA.getTime() - 24 * 3600 * 1000).toISOString() });
  const semanaPassada = reserva({ criado_em: new Date(AGORA.getTime() - 10 * 24 * 3600 * 1000).toISOString() });
  const todas = [hoje, ontem, semanaPassada];

  it('filtra por estado', () => {
    const semLeito = filtrarReservas(
      [...todas, reserva({ estado: 'ATENDIDA', atendida_em: AGORA.toISOString() })],
      'SEM_LEITO' as FiltroEstado,
      'TUDO' as FiltroPeriodo,
      AGORA,
    );
    expect(semLeito).toHaveLength(3);
  });

  it('filtra por período: hoje, 7 dias e tudo', () => {
    expect(filtrarReservas(todas, 'TODAS' as FiltroEstado, 'HOJE' as FiltroPeriodo, AGORA)).toHaveLength(1);
    expect(filtrarReservas(todas, 'TODAS' as FiltroEstado, '7DIAS' as FiltroPeriodo, AGORA)).toHaveLength(2);
    expect(filtrarReservas(todas, 'TODAS' as FiltroEstado, 'TUDO' as FiltroPeriodo, AGORA)).toHaveLength(3);
  });

  it('ordena do mais recente para o mais antigo', () => {
    const lista = filtrarReservas(todas, 'TODAS' as FiltroEstado, 'TUDO' as FiltroPeriodo, AGORA);
    expect(lista.map((r) => r.id)).toEqual([hoje.id, ontem.id, semanaPassada.id]);
  });
});

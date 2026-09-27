import { describe, expect, it } from 'vitest';
import { construirLinhaDoTempo, type EventoLinha } from '../src/lib/logica-historico';
import type { ReservaDetalhe } from '../src/lib/tipos';

const CRIACAO = '2026-09-27T09:00:00Z';
const EDICAO = '2026-09-27T09:30:00Z';
const LIMPEZA_INICIO = '2026-09-27T10:00:00Z';
const LIMPEZA_FIM = '2026-09-27T10:40:00Z';
const VESTIR_FIM = '2026-09-27T11:00:00Z';
const ATENDIDA = '2026-09-27T11:10:00Z';

function detalhe(dados: Partial<ReservaDetalhe> = {}): ReservaDetalhe {
  return {
    reserva: {
      id: '00000000-0000-4000-8000-000000000001',
      criado_em: CRIACAO,
      atendimento: '1001',
      nome_paciente: 'Paciente Teste',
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
      prioridade: 2,
      estado: 'ATENDIDA',
      leito_id: '00000000-0000-4000-8000-000000000010',
      leito: '201',
      criado_por: '00000000-0000-4000-8000-000000000001',
      criado_por_nome: 'Usuário NIR',
      leito_associado_em: EDICAO,
      atendida_em: ATENDIDA,
      cancelada_em: null,
      motivo_cancelamento: null,
    },
    execucoes: [
      {
        id: '00000000-0000-4000-8000-0000000000a1',
        etapa: 'LIMPEZA',
        tipo_limpeza: 'LEITO',
        inicio_em: LIMPEZA_INICIO,
        fim_em: LIMPEZA_FIM,
        entrada_manual: false,
        leito: '201',
        inicio_por_nome: null,
        fim_por_nome: null,
        colaboradora: 'Marcos (carrinho 01)',
      },
      {
        id: '00000000-0000-4000-8000-0000000000a2',
        etapa: 'VESTIR',
        tipo_limpeza: null,
        inicio_em: LIMPEZA_FIM,
        fim_em: VESTIR_FIM,
        entrada_manual: true,
        leito: '201',
        inicio_por_nome: 'Camareira Ana',
        fim_por_nome: 'Camareira Ana',
        colaboradora: null,
      },
    ],
    historico: [
      {
        id: '00000000-0000-4000-8000-0000000000b1',
        acao: 'EDITADA',
        estado_anterior: null,
        estado_novo: null,
        dados_alterados: { alteracoes: { isolamento: null, observacao: 'novo texto' } },
        motivo: null,
        usuario_id: '00000000-0000-4000-8000-000000000001',
        colaborador_id: null,
        ocorrido_em: EDICAO,
      },
      {
        id: '00000000-0000-4000-8000-0000000000b2',
        acao: 'PRIORIDADE_DEFINIDA',
        estado_anterior: null,
        estado_novo: null,
        dados_alterados: { de: null, para: 2 },
        motivo: null,
        usuario_id: '00000000-0000-4000-8000-000000000001',
        colaborador_id: null,
        ocorrido_em: EDICAO,
      },
      {
        id: '00000000-0000-4000-8000-0000000000b3',
        acao: 'ATENDIDA',
        estado_anterior: 'LEITO_DEFINIDO',
        estado_novo: 'ATENDIDA',
        dados_alterados: null,
        motivo: null,
        usuario_id: '00000000-0000-4000-8000-000000000001',
        colaborador_id: null,
        ocorrido_em: ATENDIDA,
      },
    ],
    ...dados,
  };
}

describe('construirLinhaDoTempo (RF30)', () => {
  it('inclui o pedido criado como primeiro evento, com autor', () => {
    const eventos = construirLinhaDoTempo(detalhe());
    expect(eventos[0]?.titulo).toBe('Pedido criado');
    expect(eventos[0]?.em).toBe(CRIACAO);
    expect(eventos[0]?.detalhe).toContain('Usuário NIR');
  });

  it('ordena todos os eventos em ordem ascendente', () => {
    const eventos = construirLinhaDoTempo(detalhe());
    const ems = eventos.map((e: EventoLinha) => new Date(e.em).getTime());
    const ordenados = [...ems].sort((a, b) => a - b);
    expect(ems).toEqual(ordenados);
  });

  it('traduz ações de edição, prioridade e atendida', () => {
    const eventos = construirLinhaDoTempo(detalhe());
    const titulos = eventos.map((e) => e.titulo);
    expect(titulos).toContain('Dados alterados');
    const prioridade = eventos.find((e) => e.titulo === 'Prioridade definida');
    expect(prioridade?.detalhe).toBe('a triar → prioridade 2');
    expect(titulos).toContain('Reserva atendida — paciente pode receber');
  });

  it('inclui início e fim das execuções com tipo de limpeza e vestir', () => {
    const eventos = construirLinhaDoTempo(detalhe());
    const titulos = eventos.map((e) => e.titulo);
    expect(titulos).toContain('Limpeza iniciada');
    expect(titulos).toContain('Limpeza concluída — Limpeza de leito');
    expect(titulos).toContain('Vestir iniciado');
    expect(titulos).toContain('Vestir concluído — leito pronto');
    const fimLimpeza = eventos.find((e) => e.titulo === 'Limpeza concluída — Limpeza de leito');
    expect(fimLimpeza?.detalhe).toBeNull();
  });

  it('usa o motivo no cancelamento e na reassociação de leito', () => {
    const comMotivo = detalhe({
      reserva: {
        ...(detalhe().reserva as never),
        estado: 'CANCELADA',
        atendida_em: null,
        cancelada_em: ATENDIDA,
        motivo_cancelamento: 'alta antecipada',
      },
      historico: [
        {
          id: 'h1',
          acao: 'CANCELADA',
          estado_anterior: 'SEM_LEITO',
          estado_novo: 'CANCELADA',
          dados_alterados: null,
          motivo: 'alta antecipada',
          usuario_id: null,
          colaborador_id: null,
          ocorrido_em: ATENDIDA,
        },
        {
          id: 'h2',
          acao: 'LEITO_REASSOCIADO',
          estado_anterior: null,
          estado_novo: null,
          dados_alterados: { leito: '305A' },
          motivo: 'leito liberado pela gestao',
          usuario_id: null,
          colaborador_id: null,
          ocorrido_em: EDICAO,
        },
      ],
    });

    const eventos = construirLinhaDoTempo(comMotivo);
    const cancelamento = eventos.find((e) => e.titulo === 'Reserva cancelada');
    expect(cancelamento?.detalhe).toBe('alta antecipada');
    const reassociado = eventos.find((e) => e.titulo === 'Leito 305A reassociado');
    expect(reassociado?.detalhe).toBe('leito liberado pela gestao');
  });
});

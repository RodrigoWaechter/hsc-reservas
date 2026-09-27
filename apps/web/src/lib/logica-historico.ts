import { TIPOS_LIMPEZA, type ReservaDetalhe } from './tipos';

export interface EventoLinha {
  em: string;
  titulo: string;
  detalhe: string | null;
}

function rotuloPrioridade(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return 'a triar';
  return `prioridade ${String(valor)}`;
}

function rotuloCampo(campo: string): string {
  return campo.replace(/_id$/, '').replace(/_/g, ' ');
}

function resumoAlteracoes(dados: unknown): string | null {
  if (dados === null || typeof dados !== 'object') return null;
  const entradas = Object.entries(dados as Record<string, unknown>);
  if (entradas.length === 0) return null;
  return entradas.map(([campo, valor]) => `${rotuloCampo(campo)}: ${String(valor)}`).join(', ');
}

/**
 * Monta a linha do tempo da reserva a partir do pedido, do histórico (RN13/RF41)
 * e das execuções de limpeza/vestir (RF30).
 */
export function construirLinhaDoTempo(detalhe: ReservaDetalhe): EventoLinha[] {
  const { reserva, execucoes, historico } = detalhe;
  const eventos: EventoLinha[] = [
    {
      em: reserva.criado_em,
      titulo: 'Pedido criado',
      detalhe: reserva.criado_por_nome ? `por ${reserva.criado_por_nome} — ${reserva.setor_origem}` : reserva.setor_origem,
    },
  ];

  for (const h of historico) {
    const dados = h.dados_alterados ?? {};
    switch (h.acao) {
      case 'EDITADA':
        eventos.push({
          em: h.ocorrido_em,
          titulo: 'Dados alterados',
          detalhe: resumoAlteracoes(dados.alteracoes) ?? 'alterações registradas',
        });
        break;
      case 'PRIORIDADE_DEFINIDA':
        eventos.push({
          em: h.ocorrido_em,
          titulo: 'Prioridade definida',
          detalhe: `${rotuloPrioridade(dados.de)} → ${rotuloPrioridade(dados.para)}`,
        });
        break;
      case 'LEITO_ASSOCIADO':
        eventos.push({
          em: h.ocorrido_em,
          titulo: `Leito ${String(dados.leito ?? '')} associado`,
          detalhe: dados.estado_confirmado ? `estado confirmado: ${String(dados.estado_confirmado)}` : null,
        });
        break;
      case 'LEITO_REASSOCIADO':
        eventos.push({
          em: h.ocorrido_em,
          titulo: `Leito ${String(dados.leito ?? '')} reassociado`,
          detalhe: h.motivo,
        });
        break;
      case 'LEITO_TROCADO':
        eventos.push({
          em: h.ocorrido_em,
          titulo: 'Leito trocado',
          detalhe: h.motivo,
        });
        break;
      case 'ATENDIDA':
        eventos.push({
          em: h.ocorrido_em,
          titulo: 'Reserva atendida — paciente pode receber',
          detalhe: reserva.leito ? `leito ${reserva.leito}` : null,
        });
        break;
      case 'CANCELADA':
        eventos.push({
          em: h.ocorrido_em,
          titulo: 'Reserva cancelada',
          detalhe: h.motivo,
        });
        break;
    }
  }

  for (const e of execucoes) {
    if (e.inicio_em) {
      eventos.push({
        em: e.inicio_em,
        titulo: e.etapa === 'LIMPEZA' ? 'Limpeza iniciada' : 'Vestir iniciado',
        detalhe: e.colaboradora ?? e.inicio_por_nome ?? (e.entrada_manual ? 'entrada manual' : null),
      });
    }
    if (e.fim_em) {
      eventos.push({
        em: e.fim_em,
        titulo:
          e.etapa === 'LIMPEZA'
            ? `Limpeza concluída${e.tipo_limpeza ? ` — ${TIPOS_LIMPEZA[e.tipo_limpeza] ?? e.tipo_limpeza}` : ''}`
            : 'Vestir concluído — leito pronto',
        detalhe: e.fim_por_nome ?? null,
      });
    }
  }

  return eventos.sort((a, b) => new Date(a.em).getTime() - new Date(b.em).getTime());
}

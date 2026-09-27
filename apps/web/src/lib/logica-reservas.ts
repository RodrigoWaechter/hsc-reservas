import type { EstadoReserva, Reserva } from './tipos';

export type FiltroEstado = 'TODAS' | EstadoReserva;
export type FiltroPeriodo = 'HOJE' | '7DIAS' | '30DIAS' | 'TUDO';

export interface GrupoPainel {
  id: 'A_TRIAR' | 'AGUARDANDO' | 'LEITO_DEFINIDO' | 'ATENDIDAS' | 'CANCELADAS';
  titulo: string;
  descricao: string;
  destaque: boolean;
  reservas: Reserva[];
}

function ordenarPorPrioridadeEHora(a: Reserva, b: Reserva): number {
  const pa = a.prioridade === null ? 4 : a.prioridade;
  const pb = b.prioridade === null ? 4 : b.prioridade;
  if (pa !== pb) return pa - pb;
  return new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime();
}

function ordenarPorHoraAntiga(a: Reserva, b: Reserva): number {
  return new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime();
}

function ordenarPorHoraRecente(a: Reserva, b: Reserva): number {
  return new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime();
}

const JANELA_ENCERRADAS_MS = 24 * 60 * 60 * 1000;

export function agruparPainel(reservas: Reserva[], agora = new Date()): GrupoPainel[] {
  const limite = agora.getTime() - JANELA_ENCERRADAS_MS;

  const aTriar: Reserva[] = [];
  const aguardando: Reserva[] = [];
  const definidas: Reserva[] = [];
  const atendidas: Reserva[] = [];
  const canceladas: Reserva[] = [];

  for (const r of reservas) {
    if (r.estado === 'SEM_LEITO') {
      (r.prioridade === null ? aTriar : aguardando).push(r);
    } else if (r.estado === 'LEITO_DEFINIDO') {
      definidas.push(r);
    } else if (r.estado === 'ATENDIDA') {
      if (r.atendida_em && new Date(r.atendida_em).getTime() >= limite) atendidas.push(r);
    } else {
      if (r.cancelada_em && new Date(r.cancelada_em).getTime() >= limite) canceladas.push(r);
    }
  }

  return [
    {
      id: 'A_TRIAR',
      titulo: 'A triar',
      descricao: 'Pedidos sem prioridade — defina a prioridade (RF20/RF22)',
      destaque: true,
      reservas: aTriar.sort(ordenarPorHoraAntiga),
    },
    {
      id: 'AGUARDANDO',
      titulo: 'Aguardando leito',
      descricao: 'Com prioridade definida',
      destaque: false,
      reservas: aguardando.sort(ordenarPorPrioridadeEHora),
    },
    {
      id: 'LEITO_DEFINIDO',
      titulo: 'Leito definido',
      descricao: 'Em preparação (limpeza, vestir ou reserva atendida)',
      destaque: false,
      reservas: definidas.sort(ordenarPorPrioridadeEHora),
    },
    {
      id: 'ATENDIDAS',
      titulo: 'Atendidas nas últimas 24 h',
      descricao: '',
      destaque: false,
      reservas: atendidas.sort(ordenarPorHoraRecente),
    },
    {
      id: 'CANCELADAS',
      titulo: 'Canceladas nas últimas 24 h',
      descricao: '',
      destaque: false,
      reservas: canceladas.sort(ordenarPorHoraRecente),
    },
  ];
}

// Rótulos usados pelo Select.Value do Base UI (sem items ele exibe o valor cru).
export const ROTULOS_FILTRO_ESTADO: Record<FiltroEstado, string> = {
  TODAS: 'Todas',
  SEM_LEITO: 'Sem leito',
  LEITO_DEFINIDO: 'Leito definido',
  ATENDIDA: 'Atendidas',
  CANCELADA: 'Canceladas',
};

export const ROTULOS_FILTRO_PERIODO: Record<FiltroPeriodo, string> = {
  HOJE: 'Hoje',
  '7DIAS': 'Últimos 7 dias',
  '30DIAS': 'Últimos 30 dias',
  TUDO: 'Todo o período',
};

export function rotuloFiltroEstado(estado: FiltroEstado): string {
  return ROTULOS_FILTRO_ESTADO[estado];
}

export function filtrarReservas(
  reservas: Reserva[],
  estado: FiltroEstado,
  periodo: FiltroPeriodo,
  agora = new Date(),
): Reserva[] {
  let inicioMs: number | null = null;
  if (periodo === 'HOJE') {
    inicioMs = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  } else if (periodo === '7DIAS') {
    inicioMs = agora.getTime() - 7 * 24 * 60 * 60 * 1000;
  } else if (periodo === '30DIAS') {
    inicioMs = agora.getTime() - 30 * 24 * 60 * 60 * 1000;
  }

  return reservas
    .filter((r) => (estado === 'TODAS' ? true : r.estado === estado))
    .filter((r) => (inicioMs === null ? true : new Date(r.criado_em).getTime() >= inicioMs))
    .sort((a, b) => new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime());
}

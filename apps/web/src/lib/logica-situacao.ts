import type { SituacaoLeito } from './tipos';

function pesoReserva(l: SituacaoLeito): number {
  if (!l.reserva_id) return 5;
  return l.prioridade ?? 4;
}

export function ordenarLeitos(a: SituacaoLeito, b: SituacaoLeito): number {
  return (
    pesoReserva(a) - pesoReserva(b) ||
    (a.estado_atualizado_em ?? '').localeCompare(b.estado_atualizado_em ?? '') ||
    a.leito.localeCompare(b.leito)
  );
}

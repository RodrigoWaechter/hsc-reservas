import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Reserva } from './tipos';
import { tocarLeitoPronto, tocarNovoPedido } from './som';

interface OpcoesAlertas {
  aoNovoPedido?: boolean;
  aoLeitoPronto?: boolean;
}

/**
 * Detecta, em tempo real, novos pedidos e reservas atendidas (leito pronto,
 * RN16) e emite os avisos sonoros/visuais (RF31, RF18). O primeiro carregamento
 * não dispara alertas; somente transições após a montagem da página.
 */
export function useAlertasReserva(
  reservas: Reserva[] | undefined,
  opcoes: OpcoesAlertas = {},
): void {
  const mapaAnterior = useRef<Map<string, string> | null>(null);
  const opcoesRef = useRef(opcoes);
  opcoesRef.current = opcoes;

  useEffect(() => {
    if (!reservas) return;

    const mapa = mapaAnterior.current;
    if (mapa) {
      for (const r of reservas) {
        const anterior = mapa.get(r.id);
        if (anterior === undefined) {
          if (opcoesRef.current.aoNovoPedido && r.estado === 'SEM_LEITO') {
            tocarNovoPedido();
            toast.info(`Nova reserva a triar: ${r.nome_paciente ?? '—'} (${r.setor_origem})`);
          }
        } else if (anterior !== r.estado) {
          if (opcoesRef.current.aoLeitoPronto && r.estado === 'ATENDIDA') {
            tocarLeitoPronto();
            toast.success(
              r.leito
                ? `Leito ${r.leito} pronto — paciente ${r.nome_paciente ?? '—'} (RF18/RN16)`
                : `Reserva atendida: ${r.nome_paciente ?? '—'}`,
            );
          }
        }
        mapa.set(r.id, r.estado);
      }
    } else {
      mapaAnterior.current = new Map(reservas.map((r) => [r.id, r.estado]));
    }
  }, [reservas]);
}

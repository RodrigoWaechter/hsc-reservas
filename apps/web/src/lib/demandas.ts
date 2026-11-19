import { useEffect, useRef } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from './api';
import { tocarNovoPedido } from './som';
import type { SituacaoLeito } from './tipos';

export function useSituacaoParaDemandas(ativo: boolean): UseQueryResult<SituacaoLeito[]> {
  return useQuery({
    queryKey: ['leitos', 'situacao'],
    queryFn: () => apiFetch<SituacaoLeito[]>('/leitos/situacao'),
    enabled: ativo,
  });
}

export function pendentesCamareira(leitos: SituacaoLeito[]): SituacaoLeito[] {
  return leitos.filter(
    (l) =>
      !l.demanda_id && ((l.estado === 'SUJO' && l.reserva_id !== null) || l.estado === 'LIMPO'),
  );
}

export function useAvisoNovas(
  chaves: string[] | undefined,
  mensagem: (novas: number) => string,
): void {
  const anteriores = useRef<Set<string> | null>(null);
  const mensagemRef = useRef(mensagem);
  mensagemRef.current = mensagem;

  useEffect(() => {
    if (!chaves) return;
    const atuais = new Set(chaves);
    if (anteriores.current) {
      const novas = chaves.filter((c) => !anteriores.current?.has(c)).length;
      if (novas > 0) {
        tocarNovoPedido();
        toast.info(mensagemRef.current(novas));
      }
    }
    anteriores.current = atuais;
  }, [chaves]);
}

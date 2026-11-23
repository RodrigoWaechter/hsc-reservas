import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch } from './api';
import { ouvirAtualizacoes, ouvirConexao } from './soquete';
import type {
  Setor,
  TipoLeito,
  Convenio,
  Leito,
  Colaboradora,
  Usuario,
  Reserva,
  ReservaDetalhe,
  ItemFila,
  ExecucaoAberta,
  HistoricoAdmin,
  MetaTempo,
} from './tipos';

export type {
  Setor,
  TipoLeito,
  Convenio,
  Leito,
  Colaboradora,
  Usuario,
  Reserva,
  ReservaDetalhe,
  ItemFila,
  ExecucaoAberta,
  HistoricoAdmin,
};

export const chaves = {
  setores: ['setores'] as const,
  tiposLeito: ['tipos-leito'] as const,
  convenios: ['convenios'] as const,
  leitos: (setorId?: string) => ['leitos', setorId ?? 'todos'] as const,
  usuarios: ['usuarios'] as const,
  colaboradoras: ['colaboradoras'] as const,
  reservas: ['reservas'] as const,
  fila: ['fila'] as const,
  execucoes: ['execucoes'] as const,
  historicoAdmin: ['historico-admin'] as const,
  metas: ['metas'] as const,
};

const CHAVE_POR_TABELA: Record<string, readonly (readonly string[])[]> = {
  setor: [['setores'], ['leitos']],
  leito: [['leitos'], ['leitos-qr'], ['reservas'], ['fila']],
  usuario: [['usuarios'], ['historico-admin']],
  colaborador: [['colaboradoras'], ['historico-admin']],
  tipo_leito: [['tipos-leito']],
  convenio: [['convenios']],
  reserva: [['leitos'], ['reservas'], ['fila']],
  execucao: [['leitos'], ['reservas'], ['fila'], ['execucoes'], ['demandas']],
  demanda: [['leitos'], ['demandas']],
  ticket: [['tickets']],
  colaborador_manutencao: [['colaboradores-manutencao'], ['oficinas']],
};

export function useInvalidacaoTempoReal(): void {
  const client = useQueryClient();
  useEffect(() => {
    const semAtualizacao = ouvirAtualizacoes((payload) => {
      const chavesParaInvalidar = CHAVE_POR_TABELA[payload.tabela];
      if (!chavesParaInvalidar) return;
      for (const chave of chavesParaInvalidar) {
        void client.invalidateQueries({ queryKey: chave });
      }
    });
    const semConexao = ouvirConexao(() => {
      void client.invalidateQueries();
    });
    return () => {
      semAtualizacao();
      semConexao();
    };
  }, [client]);
}

function useDados<T>(
  caminho: string,
  chave: readonly unknown[],
  opcoes?: { refetchInterval?: number },
): UseQueryResult<T[]> {
  return useQuery<T[]>({
    queryKey: chave,
    queryFn: async () => {
      const dados = await apiFetch<T[]>(caminho);
      return Array.isArray(dados) ? dados : (dados as T[]);
    },
    refetchInterval: opcoes?.refetchInterval,
  });
}

export function useSetores(): UseQueryResult<Setor[]> {
  return useDados('/setores', chaves.setores);
}

export function useTiposLeito(): UseQueryResult<TipoLeito[]> {
  return useDados('/tipos-leito', chaves.tiposLeito);
}

export function useConvenios(): UseQueryResult<Convenio[]> {
  return useDados('/convenios', chaves.convenios);
}

export function useLeitos(
  setorId?: string,
  opcoes?: { refetchInterval?: number },
): UseQueryResult<Leito[]> {
  const chave = chaves.leitos(setorId);
  return useQuery<Leito[]>({
    queryKey: chave,
    queryFn: () => apiFetch<Leito[]>(`/leitos${setorId ? `?setorId=${setorId}` : ''}`),
    refetchInterval: opcoes?.refetchInterval,
  });
}

export function useLeitosComQr(setorId?: string): UseQueryResult<Leito[]> {
  return useQuery<Leito[]>({
    queryKey: ['leitos-qr', setorId ?? 'todos'],
    queryFn: () => apiFetch<Leito[]>(`/leitos${setorId ? `?setorId=${setorId}&comQr=1` : '?comQr=1'}`),
  });
}

export function useUsuarios(): UseQueryResult<Usuario[]> {
  return useDados('/usuarios', chaves.usuarios);
}

export function useColaboradoras(): UseQueryResult<Colaboradora[]> {
  return useDados('/colaboradoras', chaves.colaboradoras);
}

export function useReservas(opcoes?: { refetchInterval?: number }): UseQueryResult<Reserva[]> {
  return useDados('/reservas', chaves.reservas, opcoes);
}

export function useReserva(id: string): UseQueryResult<ReservaDetalhe> {
  return useQuery<ReservaDetalhe>({
    queryKey: ['reserva', id],
    queryFn: () => apiFetch<ReservaDetalhe>(`/reservas/${id}`),
  });
}

export function useHistoricoAdmin(): UseQueryResult<HistoricoAdmin[]> {
  return useDados('/historico/admin', chaves.historicoAdmin, { refetchInterval: 60000 });
}

export function useFila(): UseQueryResult<ItemFila[]> {
  return useDados('/fila', chaves.fila);
}

export function useExecucoesAbertas(): UseQueryResult<ExecucaoAberta[]> {
  return useDados('/execucoes?abertas=1', chaves.execucoes);
}

export function useMetas(): UseQueryResult<MetaTempo[]> {
  return useDados('/metas', chaves.metas, { refetchInterval: 5 * 60000 });
}

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch } from './api';
import { obterSoquete } from './soquete';
import type { Atualizacao } from './soquete';
import type {
  Setor,
  TipoLeito,
  Convenio,
  Leito,
  Colaboradora,
  Usuario,
  Reserva,
  ItemFila,
  ExecucaoAberta,
} from './tipos';

export type {
  Setor,
  TipoLeito,
  Convenio,
  Leito,
  Colaboradora,
  Usuario,
  Reserva,
  ItemFila,
  ExecucaoAberta,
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
};

const CHAVE_POR_TABELA: Record<string, readonly (readonly string[])[]> = {
  setor: [['setores'], ['leitos']],
  leito: [['leitos'], ['leitos-qr'], ['reservas'], ['fila']],
  usuario: [['usuarios']],
  colaborador: [['colaboradoras']],
  tipo_leito: [['tipos-leito']],
  convenio: [['convenios']],
  reserva: [['leitos'], ['reservas'], ['fila']],
  execucao: [['leitos'], ['reservas'], ['fila'], ['execucoes']],
};

export function useInvalidacaoTempoReal(): void {
  const client = useQueryClient();
  useEffect(() => {
    const soquete = obterSoquete();
    if (!soquete) return;
    const aoAtualizar = (payload: Atualizacao) => {
      const chavesParaInvalidar = CHAVE_POR_TABELA[payload.tabela];
      if (!chavesParaInvalidar) return;
      for (const chave of chavesParaInvalidar) {
        void client.invalidateQueries({ queryKey: chave });
      }
    };
    soquete.on('atualizacao', aoAtualizar);
    return () => {
      soquete.off('atualizacao', aoAtualizar);
    };
  }, [client]);
}

function useDados<T>(caminho: string, chave: readonly unknown[]): UseQueryResult<T[]> {
  return useQuery<T[]>({
    queryKey: chave,
    queryFn: async () => {
      const dados = await apiFetch<T[]>(caminho);
      return Array.isArray(dados) ? dados : (dados as T[]);
    },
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

export function useLeitos(setorId?: string): UseQueryResult<Leito[]> {
  const chave = chaves.leitos(setorId);
  return useQuery<Leito[]>({
    queryKey: chave,
    queryFn: () => apiFetch<Leito[]>(`/leitos${setorId ? `?setorId=${setorId}` : ''}`),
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

export function useReservas(): UseQueryResult<Reserva[]> {
  return useDados('/reservas', chaves.reservas);
}

export function useFila(): UseQueryResult<ItemFila[]> {
  return useDados('/fila', chaves.fila);
}

export function useExecucoesAbertas(): UseQueryResult<ExecucaoAberta[]> {
  return useDados('/execucoes?abertas=1', chaves.execucoes);
}

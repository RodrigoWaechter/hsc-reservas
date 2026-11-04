import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import type { SituacaoLeito } from '@/lib/tipos';

export { ordenarLeitos } from '@/lib/logica-situacao';

export type Estado = SituacaoLeito['estado'];

export const ORDEM_ESTADOS: Estado[] = ['SUJO', 'EM_LIMPEZA', 'LIMPO', 'EM_ARRUMACAO', 'PRONTO'];

export const COR_ESTADO: Record<Estado, { borda: string; selo: string; ponto: string }> = {
  SUJO: { borda: 'border-l-red-500', selo: 'bg-red-100 text-red-800', ponto: 'bg-red-500' },
  EM_LIMPEZA: {
    borda: 'border-l-orange-500',
    selo: 'bg-orange-100 text-orange-800',
    ponto: 'bg-orange-500',
  },
  LIMPO: { borda: 'border-l-sky-500', selo: 'bg-sky-100 text-sky-800', ponto: 'bg-sky-500' },
  EM_ARRUMACAO: {
    borda: 'border-l-violet-500',
    selo: 'bg-violet-100 text-violet-800',
    ponto: 'bg-violet-500',
  },
  PRONTO: {
    borda: 'border-l-green-600',
    selo: 'bg-green-100 text-green-800',
    ponto: 'bg-green-600',
  },
};

const CHAVE_SETOR = 'situacao-leitos:setor';

export function lerSetorSalvo(): string {
  try {
    return localStorage.getItem(CHAVE_SETOR) ?? 'todos';
  } catch {
    return 'todos';
  }
}

export function salvarSetor(valor: string): void {
  try {
    localStorage.setItem(CHAVE_SETOR, valor);
  } catch {}
}

export function useSituacaoLeitos(): UseQueryResult<SituacaoLeito[]> {
  return useQuery<SituacaoLeito[]>({
    queryKey: ['leitos', 'situacao'],
    queryFn: () => apiFetch<SituacaoLeito[]>('/leitos/situacao'),
  });
}

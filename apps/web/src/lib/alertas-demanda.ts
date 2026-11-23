import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from './api';
import { useAuth } from './auth';
import { pendentesCamareira, useSituacaoParaDemandas } from './demandas';
import { tocarNovoPedido } from './som';
import type { DemandaCarrinho, SituacaoLeito } from './tipos';

/**
 * Alertas das camareiras e dos carrinhos. Não são guardados à parte: saem do
 * estado atual dos leitos e das demandas, então cada alerta fica na lista até a
 * ação ser feita (leito assumido, enviado a um carrinho ou com a etapa iniciada)
 * e some sozinho para todas, em tempo real.
 */
export type TipoAlerta =
  /** Camareira: leito limpo sem camareira. */
  | 'VESTIR'
  /** Camareira: leito sujo com reserva do NIR que ainda não foi para um carrinho. */
  | 'ENVIAR_CARRINHO'
  /** Carrinho: leito enviado por uma camareira para este carrinho. */
  | 'HIGIENIZAR';

export interface Alerta {
  chave: string;
  tipo: TipoAlerta;
  leitoId: string;
  leito: string;
  setor: string;
  prioridade: number | null;
  isolamento: string | null;
  observacao: string | null;
  /** Desde quando o leito espera (para mostrar "há X min"). */
  desde: string | null;
  enviadoPor: string | null;
}

export function textoAlerta(alerta: Alerta): string {
  switch (alerta.tipo) {
    case 'VESTIR':
      return `${alerta.leito} precisa ser vestido`;
    case 'ENVIAR_CARRINHO':
      return `${alerta.leito} precisa de higienização`;
    case 'HIGIENIZAR':
      return `${alerta.leito} precisa de higienização`;
  }
}

/** Prioridade da reserva primeiro (P1, P2…; sem prioridade por último), depois o mais antigo. */
export function ordenarAlertas(a: Alerta, b: Alerta): number {
  const pa = a.prioridade ?? Number.POSITIVE_INFINITY;
  const pb = b.prioridade ?? Number.POSITIVE_INFINITY;
  if (pa !== pb) return pa - pb;
  const da = a.desde ? Date.parse(a.desde) : Number.POSITIVE_INFINITY;
  const db = b.desde ? Date.parse(b.desde) : Number.POSITIVE_INFINITY;
  return da - db;
}

export function alertasDaCamareira(leitos: SituacaoLeito[]): Alerta[] {
  return pendentesCamareira(leitos)
    .map(
      (l): Alerta => ({
        chave: `${l.estado === 'LIMPO' ? 'VESTIR' : 'ENVIAR_CARRINHO'}:${l.leito_id}`,
        tipo: l.estado === 'LIMPO' ? 'VESTIR' : 'ENVIAR_CARRINHO',
        leitoId: l.leito_id,
        leito: l.leito,
        setor: l.setor,
        prioridade: l.prioridade,
        isolamento: l.isolamento,
        observacao: l.reserva_observacao,
        desde: l.estado_atualizado_em,
        enviadoPor: null,
      }),
    )
    .sort(ordenarAlertas);
}

export function alertasDoCarrinho(demandas: DemandaCarrinho[]): Alerta[] {
  return demandas
    .map(
      (d): Alerta => ({
        chave: `HIGIENIZAR:${d.id}`,
        tipo: 'HIGIENIZAR',
        leitoId: d.leito_id,
        leito: d.leito,
        setor: d.setor,
        prioridade: d.prioridade,
        isolamento: d.isolamento,
        observacao: d.reserva_observacao,
        desde: d.criado_em,
        enviadoPor: d.designada_por,
      }),
    )
    .sort(ordenarAlertas);
}

/** Alertas em aberto do usuário logado (camareira ou carrinho); `undefined` nos demais perfis. */
export function useAlertas(): { alertas: Alerta[] | undefined; carregando: boolean } {
  const { usuario } = useAuth();
  const ehCamareira = usuario?.perfil === 'CAMAREIRA';
  const ehCarrinho = usuario?.perfil === 'HIGIENIZACAO';
  const situacao = useSituacaoParaDemandas(ehCamareira);
  const demandas = useQuery({
    queryKey: ['demandas', 'carrinho'],
    queryFn: () => apiFetch<DemandaCarrinho[]>('/demandas/carrinho'),
    enabled: ehCarrinho,
  });

  const alertas = useMemo(() => {
    if (ehCamareira) return situacao.data ? alertasDaCamareira(situacao.data) : undefined;
    if (ehCarrinho) return demandas.data ? alertasDoCarrinho(demandas.data) : undefined;
    return undefined;
  }, [ehCamareira, ehCarrinho, situacao.data, demandas.data]);

  return {
    alertas,
    carregando: (ehCamareira && situacao.isLoading) || (ehCarrinho && demandas.isLoading),
  };
}

/**
 * Som + aviso na tela quando chega um alerta novo (o primeiro carregamento não
 * avisa). O aviso fica mais tempo na tela, mas o alerta continua na seção
 * Alertas até a ação ser feita.
 */
export function useAvisoAlertasNovos(alertas: Alerta[] | undefined): void {
  const anteriores = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!alertas) return;
    const atuais = new Set(alertas.map((a) => a.chave));
    if (anteriores.current) {
      const novos = alertas.filter((a) => !anteriores.current?.has(a.chave));
      if (novos.length > 0) {
        tocarNovoPedido();
        for (const alerta of novos.slice(0, 3)) {
          toast.info(textoAlerta(alerta), {
            description: `${alerta.setor} — veja em Alertas`,
            duration: 15000,
          });
        }
        if (novos.length > 3) {
          toast.info(`E mais ${novos.length - 3} alertas novos`, { duration: 15000 });
        }
      }
    }
    anteriores.current = atuais;
  }, [alertas]);
}

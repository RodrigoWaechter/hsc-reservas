import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { apiBlob, apiFetch, ErroApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatarDecorrido } from '@/lib/decorrido';
import { tocarNovoPedido } from '@/lib/som';
import type { Perfil } from '@/lib/tipos';

import { avisoTicket, estadosPendentes, ondeTicket, type EstadoTicket } from '@/lib/logica-tickets';

export {
  ondeTicket,
  temposPorEtapa,
  textoParaSistemaInterno,
  ticketAberto,
  type EstadoTicket,
} from '@/lib/logica-tickets';

export const ESTADOS_TICKET: Record<EstadoTicket, { rotulo: string; classe: string }> = {
  ABERTO: { rotulo: 'Aberto', classe: 'border-red-300 bg-red-50 text-red-800' },
  ENCAMINHADO: { rotulo: 'Encaminhado', classe: 'border-amber-300 bg-amber-50 text-amber-900' },
  EM_REPARO: { rotulo: 'Em reparo', classe: 'border-sky-300 bg-sky-50 text-sky-900' },
  AGUARDANDO_REVISAO: {
    rotulo: 'Aguardando revisão',
    classe: 'border-violet-300 bg-violet-50 text-violet-900',
  },
  FINALIZADO: { rotulo: 'Finalizado', classe: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  CANCELADO: { rotulo: 'Cancelado', classe: 'border-zinc-300 bg-zinc-100 text-zinc-600' },
  REGISTRADO: {
    rotulo: 'Registrado no sistema interno',
    classe: 'border-teal-300 bg-teal-50 text-teal-900',
  },
};

export const TIPOS_EVENTO: Record<string, string> = {
  ABERTO: 'Ticket aberto',
  ENCAMINHADO: 'Encaminhado à oficina',
  REENCAMINHADO: 'Reencaminhado',
  REPARO_INICIADO: 'Reparo iniciado',
  REPARO_CONCLUIDO: 'Reparo concluído — enviado para revisão',
  DEVOLVIDO: 'Devolvido à oficina',
  FINALIZADO: 'Finalizado',
  CANCELADO: 'Cancelado',
  REGISTRADO: 'Registrado no sistema interno',
};

export interface Ticket {
  id: string;
  numero: number;
  estado: EstadoTicket;
  origem: 'AVULSO' | 'CHECKLIST';
  descricao: string;
  local: string | null;
  leito_id: string | null;
  leito: string | null;
  setor: string | null;
  oficina_id: string | null;
  oficina: string | null;
  oficina_terceirizada: boolean | null;
  oficina_orientacao: string | null;
  responsavel_id: string | null;
  responsavel: string | null;
  aberto_em: string;
  aberto_por_nome: string;
  encaminhado_em: string | null;
  reparo_inicio_em: string | null;
  reparo_fim_em: string | null;
  encerrado_em: string | null;
  atualizado_em: string;
  protocolo_externo: string | null;
  fotos: number;
}

export interface EventoTicket {
  id: string;
  tipo: string;
  estado_anterior: EstadoTicket | null;
  estado_novo: EstadoTicket | null;
  ocorrido_em: string;
  autor_nome: string | null;
  oficina: string | null;
  colaborador: string | null;
  observacao: string | null;
}

export interface FotoTicket {
  id: string;
  etapa: 'ABERTURA' | 'CONCLUSAO';
  enviada_em: string;
}

export interface TicketDetalhe extends Ticket {
  eventos: EventoTicket[];
  lista_fotos: FotoTicket[];
}

export interface Oficina {
  id: string;
  nome: string;
  terceirizada: boolean;
  orientacao: string | null;
  ativo: boolean;
  minha: boolean;
  colaboradores: { id: string; nome: string; ativo: boolean }[];
}

export interface ColaboradorManutencao {
  id: string;
  nome: string;
  ativo: boolean;
  oficinas: string[];
}

export interface LeitoTicket {
  id: string;
  identificacao: string;
  setor: string;
}

export const PERFIS_ABREM_TICKET: Perfil[] = [
  'CAMAREIRA',
  'GESTAO_HIGIENIZACAO',
  'GESTAO_MANUTENCAO',
  'NIR',
  'ADMIN',
];

export function useTickets(ativo = true): UseQueryResult<Ticket[]> {
  return useQuery({
    queryKey: ['tickets', 'lista'],
    queryFn: () => apiFetch<Ticket[]>('/tickets'),
    refetchInterval: 60_000,
    enabled: ativo,
  });
}

export function useTicket(id: string | null): UseQueryResult<TicketDetalhe> {
  return useQuery({
    queryKey: ['tickets', 'detalhe', id],
    queryFn: () => apiFetch<TicketDetalhe>(`/tickets/${id}`),
    enabled: id !== null,
  });
}

export function useOficinas(): UseQueryResult<Oficina[]> {
  return useQuery({ queryKey: ['oficinas'], queryFn: () => apiFetch<Oficina[]>('/oficinas') });
}

export function useColaboradoresManutencao(): UseQueryResult<ColaboradorManutencao[]> {
  return useQuery({
    queryKey: ['colaboradores-manutencao'],
    queryFn: () => apiFetch<ColaboradorManutencao[]>('/colaboradores-manutencao'),
  });
}

export function useLeitosTicket(ativo = true): UseQueryResult<LeitoTicket[]> {
  return useQuery({
    queryKey: ['tickets', 'leitos'],
    queryFn: () => apiFetch<LeitoTicket[]>('/tickets/leitos'),
    enabled: ativo,
    staleTime: 5 * 60_000,
  });
}

/**
 * Reduz a foto no próprio tablet (lado maior até 1280 px, JPEG) antes de enviar:
 * uma foto de câmera de 4 MB vira ~200 KB.
 */
export async function comprimirFoto(arquivo: File, ladoMaximo = 1280): Promise<string> {
  if (!arquivo.type.startsWith('image/')) {
    throw new ErroApi('FOTO_INVALIDA', 'O arquivo escolhido não é uma imagem.', 400);
  }
  const bitmap = await createImageBitmap(arquivo).catch(() => null);
  if (!bitmap) {
    throw new ErroApi('FOTO_INVALIDA', 'Não foi possível ler a foto.', 400);
  }
  const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height));
  const largura = Math.round(bitmap.width * escala);
  const altura = Math.round(bitmap.height * escala);
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const ctx = tela.getContext('2d');
  if (!ctx) throw new ErroApi('FOTO_INVALIDA', 'Não foi possível preparar a foto.', 400);
  ctx.drawImage(bitmap, 0, 0, largura, altura);
  bitmap.close();
  return tela.toDataURL('image/jpeg', 0.75);
}

export async function enviarFotos(
  ticketId: string,
  etapa: 'ABERTURA' | 'CONCLUSAO',
  fotos: string[],
): Promise<number> {
  let falhas = 0;
  for (const imagem of fotos) {
    try {
      await apiFetch(`/tickets/${ticketId}/fotos`, {
        method: 'POST',
        body: JSON.stringify({ etapa, imagem }),
      });
    } catch {
      falhas += 1;
    }
  }
  return falhas;
}

/** <img> não manda o token: baixa a foto com autenticação e mostra como blob. */
export function useUrlFoto(ticketId: string, fotoId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    let criada: string | null = null;
    apiBlob(`/tickets/${ticketId}/fotos/${fotoId}`)
      .then((blob) => {
        if (!ativo || !blob) return;
        criada = URL.createObjectURL(blob);
        setUrl(criada);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [ticketId, fotoId]);
  return url;
}

export const ROTULO_TEMPO_ETAPA: Record<string, string> = {
  ABERTO: 'Esperando encaminhamento',
  ENCAMINHADO: 'Na fila da oficina',
  EM_REPARO: 'Em reparo',
  AGUARDANDO_REVISAO: 'Esperando revisão',
};

export function formatarDuracao(ms: number): string {
  const minutos = Math.floor(ms / 60000);
  if (minutos < 1) return 'menos de 1 min';
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);
  if (dias >= 1) return `${dias}d ${horas % 24}h`;
  return `${horas}h ${minutos % 60}min`;
}

/**
 * Tickets que esperam ação do perfil logado (contador no menu). Avisa com som
 * quando chega um novo, como os alertas da camareira.
 */
export function useTicketsPendentes(): number | undefined {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil;
  const estados = perfil ? estadosPendentes(perfil) : undefined;
  const consulta = useTickets(estados !== undefined);
  const pendentes = useMemo(
    () => (estados ? (consulta.data ?? []).filter((t) => estados.includes(t.estado)) : []),
    [consulta.data, estados],
  );
  const anteriores = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!consulta.data) return;
    // A chave inclui o estado: um ticket que volta para revisão avisa de novo.
    const chaves = new Set(pendentes.map((t) => `${t.id}:${t.estado}`));
    if (anteriores.current) {
      const novos = pendentes.filter(
        (t) =>
          !anteriores.current?.has(`${t.id}:${t.estado}`) &&
          perfil &&
          avisoTicket(perfil, t.estado),
      );
      if (novos.length > 0) {
        tocarNovoPedido();
        for (const t of novos.slice(0, 3)) {
          toast.info(`Ticket #${t.numero} ${perfil ? avisoTicket(perfil, t.estado) : ''}`, {
            description: `${ondeTicket(t)} — ${t.descricao}`,
            duration: 15000,
          });
        }
      }
    }
    anteriores.current = chaves;
  }, [consulta.data, pendentes, perfil]);

  return estados ? (consulta.data ? pendentes.length : undefined) : undefined;
}

/** "há 5 min" / "agora" — evita o "há agora". */
export function haQuanto(iso: string, agora: number): string {
  const d = formatarDecorrido(iso, new Date(agora));
  return d === 'agora' || d === '' ? 'agora' : `há ${d}`;
}

/**
 * Copia para a área de transferência. Sem HTTPS o navigator.clipboard não existe,
 * então cai no jeito antigo (textarea + execCommand). Devolve false se nada deu certo.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      // segue para o jeito antigo
    }
  }
  const area = document.createElement('textarea');
  area.value = texto;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

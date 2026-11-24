import { formatarDataHora } from './decorrido';
import type { Perfil } from './tipos';

export type EstadoTicket =
  | 'ABERTO'
  | 'ENCAMINHADO'
  | 'EM_REPARO'
  | 'AGUARDANDO_REVISAO'
  | 'FINALIZADO'
  | 'CANCELADO'
  | 'REGISTRADO';

/** REGISTRADO: a gestão da higienização levou o ticket para o sistema interno do hospital. */
const ESTADOS_ENCERRADOS: EstadoTicket[] = ['FINALIZADO', 'CANCELADO', 'REGISTRADO'];

export function ticketAberto(t: { estado: EstadoTicket }): boolean {
  return !ESTADOS_ENCERRADOS.includes(t.estado);
}

export function ondeTicket(t: {
  leito: string | null;
  setor: string | null;
  local: string | null;
}): string {
  if (t.leito) return t.setor ? `Leito ${t.leito} · ${t.setor}` : `Leito ${t.leito}`;
  return t.local ?? '—';
}

const ORDEM_ETAPAS: EstadoTicket[] = ['ABERTO', 'ENCAMINHADO', 'EM_REPARO', 'AGUARDANDO_REVISAO'];

/**
 * Quanto tempo o ticket ficou em cada etapa, somando as idas e voltas
 * (ex.: devolvido para a oficina conta o reparo duas vezes).
 */
export function temposPorEtapa(
  eventos: { estado_novo: EstadoTicket | null; ocorrido_em: string }[],
  agora = Date.now(),
): { etapa: EstadoTicket; ms: number }[] {
  const soma = new Map<EstadoTicket, number>();
  const ordenados = [...eventos]
    .filter((e) => e.estado_novo !== null)
    .sort((a, b) => new Date(a.ocorrido_em).getTime() - new Date(b.ocorrido_em).getTime());
  ordenados.forEach((e, i) => {
    const estado = e.estado_novo as EstadoTicket;
    if (ESTADOS_ENCERRADOS.includes(estado)) return;
    const inicio = new Date(e.ocorrido_em).getTime();
    const proximo = ordenados[i + 1];
    const fim = proximo ? new Date(proximo.ocorrido_em).getTime() : agora;
    soma.set(estado, (soma.get(estado) ?? 0) + Math.max(0, fim - inicio));
  });
  return ORDEM_ETAPAS.filter((e) => soma.has(e)).map((etapa) => ({
    etapa,
    ms: soma.get(etapa) ?? 0,
  }));
}

/**
 * O que espera ação de cada perfil: a gestão da higienização registra os abertos no
 * sistema interno; a de manutenção encaminha e revisa; a oficina inicia e conclui.
 */
const PENDENTES_POR_PERFIL: Partial<Record<Perfil, EstadoTicket[]>> = {
  GESTAO_HIGIENIZACAO: ['ABERTO'],
  GESTAO_MANUTENCAO: ['ABERTO', 'AGUARDANDO_REVISAO'],
  OFICINA: ['ENCAMINHADO', 'EM_REPARO'],
};

export function estadosPendentes(perfil: Perfil): EstadoTicket[] | undefined {
  return PENDENTES_POR_PERFIL[perfil];
}

const AVISO_POR_ESTADO: Partial<Record<EstadoTicket, string>> = {
  ABERTO: 'para encaminhar',
  AGUARDANDO_REVISAO: 'para revisar',
  ENCAMINHADO: 'para a sua oficina',
};

/** Complemento do aviso "Ticket #N …" quando chega um ticket pendente. */
export function avisoTicket(perfil: Perfil, estado: EstadoTicket): string | undefined {
  if (perfil === 'GESTAO_HIGIENIZACAO' && estado === 'ABERTO') return 'para registrar';
  return AVISO_POR_ESTADO[estado];
}

/** Texto pronto para colar no sistema interno do hospital. */
export function textoParaSistemaInterno(t: {
  numero: number;
  leito: string | null;
  setor: string | null;
  local: string | null;
  descricao: string;
  aberto_por_nome: string;
  aberto_em: string;
  origem: 'AVULSO' | 'CHECKLIST';
  lista_fotos: { etapa: 'ABERTURA' | 'CONCLUSAO' }[];
}): string {
  const fotos = t.lista_fotos.filter((f) => f.etapa === 'ABERTURA').length;
  return [
    `Ticket #${t.numero}`,
    `Local: ${ondeTicket(t)}`,
    `Problema: ${t.descricao}`,
    `Aberto por ${t.aberto_por_nome} em ${formatarDataHora(t.aberto_em)}` +
      (t.origem === 'CHECKLIST' ? ' · pelo checklist do vestir' : ''),
    ...(fotos > 0 ? [`Fotos: ${fotos}`] : []),
  ].join('\n');
}

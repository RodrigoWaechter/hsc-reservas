import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Camera, Plus, Search, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogoAbrirTicket } from '@/componentes/abrir-ticket';
import { DialogoDetalheTicket, EtiquetaEstado } from '@/componentes/detalhe-ticket';
import { useAuth } from '@/lib/auth';

import {
  ESTADOS_TICKET,
  haQuanto,
  PERFIS_ABREM_TICKET,
  ondeTicket,
  ticketAberto,
  useOficinas,
  useTickets,
  type EstadoTicket,
  type Ticket,
} from '@/lib/tickets';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';

type Filtro = 'ABERTOS' | EstadoTicket | 'ENCERRADOS';

const ESTADOS_EM_ANDAMENTO: EstadoTicket[] = [
  'ABERTO',
  'ENCAMINHADO',
  'EM_REPARO',
  'AGUARDANDO_REVISAO',
];

function passaFiltro(t: Ticket, filtro: Filtro, separarRegistrados: boolean): boolean {
  if (filtro === 'ABERTOS') return ticketAberto(t);
  if (filtro === 'ENCERRADOS') {
    return !ticketAberto(t) && !(separarRegistrados && t.estado === 'REGISTRADO');
  }
  return t.estado === filtro;
}

function CartaoTicket({
  ticket,
  agora,
  aoAbrir,
}: {
  ticket: Ticket;
  agora: number;
  aoAbrir: () => void;
}): ReactNode {
  const desde = ticket.encerrado_em ?? ticket.atualizado_em;
  return (
    <button
      type="button"
      onClick={aoAbrir}
      className="flex w-full flex-col gap-1.5 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            #{ticket.numero} · {ondeTicket(ticket)}
          </p>
          <p className="line-clamp-2 text-sm">{ticket.descricao}</p>
        </div>
        <EtiquetaEstado estado={ticket.estado} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          Aberto por {ticket.aberto_por_nome} {haQuanto(ticket.aberto_em, agora)}
        </span>
        {ticket.oficina && (
          <span className="flex items-center gap-1">
            <Wrench className="size-3" />
            {ticket.oficina}
            {ticket.responsavel ? ` · ${ticket.responsavel}` : ''}
          </span>
        )}
        {ticket.protocolo_externo && (
          <span className="font-medium text-teal-800">Nº {ticket.protocolo_externo}</span>
        )}
        {ticket.fotos > 0 && (
          <span className="flex items-center gap-1">
            <Camera className="size-3" />
            {ticket.fotos}
          </span>
        )}
        {ticketAberto(ticket) && ticket.estado !== 'ABERTO' && (
          <span>
            {haQuanto(desde, agora) === 'agora'
              ? 'mudou de etapa agora'
              : `nesta etapa ${haQuanto(desde, agora)}`}
          </span>
        )}
      </div>
    </button>
  );
}

function ListaTickets(): ReactNode {
  const { usuario } = useAuth();
  const consulta = useTickets();
  const oficinas = useOficinas();
  useTick(30_000);
  const agora = Date.now();
  const ehGestaoHigienizacao = usuario?.perfil === 'GESTAO_HIGIENIZACAO';
  const [filtro, setFiltro] = useState<Filtro>(ehGestaoHigienizacao ? 'ABERTO' : 'ABERTOS');
  const [oficina, setOficina] = useState('todas');
  const [busca, setBusca] = useState('');
  const [abrindo, setAbrindo] = useState(false);
  const [detalhe, setDetalhe] = useState<string | null>(null);

  const perfil = usuario?.perfil;
  const ehOficina = perfil === 'OFICINA';
  const podeAbrir = perfil !== undefined && PERFIS_ABREM_TICKET.includes(perfil);
  const minhaOficina = oficinas.data?.find((o) => o.minha);

  const tickets = consulta.data ?? [];
  const contagem = useMemo(() => {
    const mapa = new Map<EstadoTicket, number>();
    for (const t of tickets) mapa.set(t.estado, (mapa.get(t.estado) ?? 0) + 1);
    return mapa;
  }, [tickets]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return tickets.filter(
      (t) =>
        passaFiltro(t, filtro, ehGestaoHigienizacao) &&
        (oficina === 'todas' || (oficina === 'sem' ? !t.oficina_id : t.oficina_id === oficina)) &&
        (termo === '' ||
          String(t.numero) === termo.replace('#', '') ||
          ondeTicket(t).toLowerCase().includes(termo) ||
          t.descricao.toLowerCase().includes(termo)),
    );
  }, [tickets, filtro, oficina, busca, ehGestaoHigienizacao]);

  // Enquanto a manutenção não usa o sistema, a gestão da higienização só registra os abertos.
  const filtros: { valor: Filtro; rotulo: string; qtd?: number }[] = ehGestaoHigienizacao
    ? [
        { valor: 'ABERTO', rotulo: 'A registrar', qtd: contagem.get('ABERTO') ?? 0 },
        { valor: 'REGISTRADO', rotulo: 'Registrados' },
        { valor: 'ENCERRADOS', rotulo: 'Encerrados' },
      ]
    : [
        {
          valor: 'ABERTOS',
          rotulo: 'Em andamento',
          qtd: ESTADOS_EM_ANDAMENTO.reduce((s, e) => s + (contagem.get(e) ?? 0), 0),
        },
        ...ESTADOS_EM_ANDAMENTO.filter((e) => !(ehOficina && e === 'ABERTO')).map((e) => ({
          valor: e,
          rotulo: ESTADOS_TICKET[e].rotulo,
          qtd: contagem.get(e) ?? 0,
        })),
        { valor: 'ENCERRADOS', rotulo: 'Encerrados' },
      ];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Tickets de manutenção{minhaOficina ? ` — ${minhaOficina.nome}` : ''}
          </h1>
          <p className="text-sm text-muted-foreground">
            {ehOficina
              ? 'Tickets encaminhados para a sua oficina. Inicie o reparo e, ao terminar, conclua para a gestão revisar.'
              : ehGestaoHigienizacao
                ? 'Tickets abertos pelas camareiras. Registre cada um no sistema interno do hospital e marque aqui como registrado.'
                : perfil === 'GESTAO_MANUTENCAO'
                  ? 'Encaminhe os tickets abertos para a oficina certa e revise os reparos concluídos.'
                  : 'Problemas encontrados nos leitos e o andamento de cada um na manutenção.'}
          </p>
        </div>
        {podeAbrir && (
          <Button className="h-11" onClick={() => setAbrindo(true)}>
            <Plus className="size-4" />
            Abrir ticket
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {filtros.map((f) => (
          <Button
            key={f.valor}
            variant={filtro === f.valor ? 'default' : 'outline'}
            size="sm"
            className="h-9"
            onClick={() => setFiltro(f.valor)}
          >
            {f.rotulo}
            {f.qtd !== undefined && (
              <span
                className={cn(
                  'ml-1 rounded-full px-1.5 text-xs',
                  filtro === f.valor ? 'bg-primary-foreground/20' : 'bg-muted',
                )}
              >
                {f.qtd}
              </span>
            )}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-10 pl-9"
            placeholder="Buscar por número, leito ou descrição"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        {!ehOficina && !ehGestaoHigienizacao && (
          <select
            aria-label="Oficina"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={oficina}
            onChange={(e) => setOficina(e.target.value)}
          >
            <option value="todas">Todas as oficinas</option>
            <option value="sem">Sem oficina (a encaminhar)</option>
            {(oficinas.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        )}
      </div>

      {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {consulta.isError && (
        <p className="text-sm text-destructive">Não foi possível carregar os tickets.</p>
      )}
      {consulta.isSuccess && visiveis.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhum ticket aqui.
        </p>
      )}

      <div className="flex flex-col gap-2">
        {visiveis.map((t) => (
          <CartaoTicket key={t.id} ticket={t} agora={agora} aoAbrir={() => setDetalhe(t.id)} />
        ))}
      </div>

      {(filtro === 'ENCERRADOS' || filtro === 'REGISTRADO') && (
        <p className="text-xs text-muted-foreground">
          Mostrando os encerrados dos últimos 60 dias.
        </p>
      )}

      {abrindo && <DialogoAbrirTicket aoFechar={() => setAbrindo(false)} />}
      {detalhe && <DialogoDetalheTicket ticketId={detalhe} aoFechar={() => setDetalhe(null)} />}
    </div>
  );
}

/** A camareira abre tickets, mas não acompanha nenhum: a tela dela é só o botão. */
function AbrirTicketCamareira(): ReactNode {
  const [abrindo, setAbrindo] = useState(false);
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 pt-6 text-center">
      <Wrench className="size-10 text-muted-foreground" />
      <div>
        <h1 className="text-2xl font-semibold">Abrir ticket de manutenção</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Encontrou algo quebrado ou com defeito? Tire uma foto e descreva o problema. A gestão da
          higienização recebe na hora e registra no sistema de manutenção do hospital.
        </p>
      </div>
      <Button className="h-14 px-8 text-base" onClick={() => setAbrindo(true)}>
        <Plus className="size-5" />
        Abrir ticket
      </Button>
      {abrindo && <DialogoAbrirTicket aoFechar={() => setAbrindo(false)} />}
    </div>
  );
}

export function PaginaTickets(): ReactNode {
  const { usuario } = useAuth();
  return usuario?.perfil === 'CAMAREIRA' ? <AbrirTicketCamareira /> : <ListaTickets />;
}

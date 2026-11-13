import { useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, MonitorPlay } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BadgeEstadoLeito } from '@/components/estado-leito';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiFetch, ErroApi } from '@/lib/api';
import { useLeitos, useReservas, useSetores } from '@/lib/dados';
import { FormularioReserva } from '@/componentes/formulario-reserva';
import { useAlertasReserva } from '@/lib/alertas';
import { formatarDecorrido } from '@/lib/decorrido';
import { agruparPainel, type GrupoPainel } from '@/lib/logica-reservas';
import { useTick } from '@/lib/tique';
import { ESTADOS_LEITO, ROTULO_PRIORIDADE, type Leito, type Reserva } from '@/lib/tipos';

function DialogoLeito({
  reserva,
  modo,
  aoFechar,
}: {
  reserva: Reserva;
  modo: 'associar' | 'trocar';
  aoFechar: (concluido: boolean) => void;
}): ReactNode {
  const client = useQueryClient();
  const consulta = useLeitos();
  const leitos = useMemo(() => consulta.data ?? [], [consulta.data]);

  const [busca, setBusca] = useState('');
  const [leitoId, setLeitoId] = useState<string | null>(null);
  const [estadoConfirmado, setEstadoConfirmado] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');

  const leitoSelecionado = leitos.find((l) => l.id === leitoId) ?? null;

  const candidatos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return leitos
      .filter((l) => l.ativo)
      .filter((l) => !(l.reserva_id !== null && l.reserva_id !== reserva.id))
      .filter(
        (l) =>
          termo === '' ||
          l.identificacao.toLowerCase().includes(termo) ||
          l.setor.toLowerCase().includes(termo),
      )
      .sort(
        (a, b) => a.setor.localeCompare(b.setor) || a.identificacao.localeCompare(b.identificacao),
      )
      .slice(0, 60);
  }, [leitos, busca, reserva.id]);

  const confirmar = useMutation({
    mutationFn: async () => {
      const corpo = {
        leitoId: leitoId ?? '',
        estadoConfirmado: estadoConfirmado ?? leitoSelecionado?.estado ?? 'SUJO',
        motivo,
      };
      if (modo === 'trocar') {
        return apiFetch(`/reservas/${reserva.id}/leito/troca`, {
          method: 'POST',
          body: JSON.stringify(corpo),
        });
      }
      return apiFetch(`/reservas/${reserva.id}/leito`, {
        method: 'POST',
        body: JSON.stringify({ leitoId: corpo.leitoId, estadoConfirmado: corpo.estadoConfirmado }),
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservas'] });
      void client.invalidateQueries({ queryKey: ['leitos'] });
      toast.success(
        modo === 'trocar'
          ? `Reserva movida para o leito ${leitoSelecionado?.identificacao} (RF24).`
          : `Leito ${leitoSelecionado?.identificacao} associado à reserva (RF23).`,
      );
      aoFechar(true);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao definir o leito.');
    },
  });

  function escolher(leito: Leito): void {
    setLeitoId(leito.id);
    setEstadoConfirmado(
      leito.estado === 'EM_LIMPEZA' || leito.estado === 'EM_ARRUMACAO' ? null : leito.estado,
    );
  }

  function enviar(evento: FormEvent): void {
    evento.preventDefault();
    if (!leitoId) {
      toast.error('Selecione o leito (RF23).');
      return;
    }
    if (modo === 'trocar' && motivo.trim() === '') {
      toast.error('Informe o motivo da troca (RN07/RF24).');
      return;
    }
    void confirmar.mutateAsync();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar(false)}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {modo === 'trocar' ? 'Trocar leito da reserva' : 'Definir leito da reserva'}
          </DialogTitle>
          <DialogDescription>
            {modo === 'trocar'
              ? `Leito atual: ${reserva.leito}. Informe o motivo (RN07); o leito anterior mantém seu estado.`
              : `Reserva de ${reserva.nome_paciente ?? '—'} (${reserva.setor_origem}). Confirme o estado visto no MV (RN06).`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="leito-busca">Buscar por setor ou identificação</Label>
            <Input
              id="leito-busca"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Ex.: 405B ou Clínica"
            />
          </div>
          <div className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-md border p-2">
            {candidatos.map((leito) => (
              <button
                type="button"
                key={leito.id}
                onClick={() => escolher(leito)}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm ${
                  leitoId === leito.id ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
                }`}
              >
                <span>
                  <span className="font-medium">{leito.identificacao}</span>
                  <span className="ml-2 text-xs opacity-75">{leito.setor}</span>
                </span>
                <span className="flex items-center gap-1">
                  {leito.estado === 'PRONTO' && (
                    <Badge variant="default" className="text-xs">
                      Pronto (antecipado)
                    </Badge>
                  )}
                  {leito.reserva_id && (
                    <Badge variant="outline" className="text-xs">
                      com reserva
                    </Badge>
                  )}
                  <BadgeEstadoLeito estado={leito.estado} />
                </span>
              </button>
            ))}
            {candidatos.length === 0 && (
              <p className="p-2 text-sm text-muted-foreground">
                Nenhum leito disponível para a busca atual.
              </p>
            )}
          </div>

          {leitoSelecionado &&
            (leitoSelecionado.estado === 'EM_LIMPEZA' ||
            leitoSelecionado.estado === 'EM_ARRUMACAO' ? (
              <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
                Leito em {ESTADOS_LEITO[leitoSelecionado.estado].toLowerCase()} — a reserva
                acompanha o andamento da execução (RN06), sem confirmação de estado.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <Label>Estado confirmado (RN06)</Label>
                <Select
                  value={estadoConfirmado}
                  onValueChange={(v) => setEstadoConfirmado(v ?? null)}
                  items={{ SUJO: 'Sujo', LIMPO: 'Limpo', PRONTO: 'Pronto' }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Confirme o estado do leito" />
                  </SelectTrigger>
                  <SelectContent>
                    {(['SUJO', 'LIMPO', 'PRONTO'] as const).map((e) => (
                      <SelectItem key={e} value={e}>
                        {ESTADOS_LEITO[e]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}

          {modo === 'trocar' && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="leito-motivo">Motivo da troca (obrigatório)</Label>
              <Input
                id="leito-motivo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: paciente precisará de isolamento"
              />
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={confirmar.isPending || !leitoId}>
              {confirmar.isPending
                ? 'Salvando...'
                : modo === 'trocar'
                  ? 'Trocar leito'
                  : 'Associar leito'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ControlePrioridade({ reserva }: { reserva: Reserva }): ReactNode {
  const client = useQueryClient();
  const definir = useMutation({
    mutationFn: async (prioridade: number | null) =>
      apiFetch(`/reservas/${reserva.id}/prioridade`, {
        method: 'PATCH',
        body: JSON.stringify({ prioridade }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservas'] });
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao definir a prioridade.');
    },
  });

  return (
    <Select
      value={reserva.prioridade === null ? 'nula' : String(reserva.prioridade)}
      onValueChange={(v) => definir.mutate(v === 'nula' ? null : Number(v))}
      items={{ nula: 'A triar', '1': 'Prioridade 1', '2': 'Prioridade 2', '3': 'Prioridade 3' }}
      disabled={definir.isPending}
    >
      <SelectTrigger className="h-8 w-32 text-xs" aria-label="Prioridade">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="nula">A triar</SelectItem>
        <SelectItem value="1">Prioridade 1</SelectItem>
        <SelectItem value="2">Prioridade 2</SelectItem>
        <SelectItem value="3">Prioridade 3</SelectItem>
      </SelectContent>
    </Select>
  );
}

function DialogoCancelamento({
  reserva,
  aoFechar,
}: {
  reserva: Reserva;
  aoFechar: (concluido: boolean) => void;
}): ReactNode {
  const client = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const cancelar = useMutation({
    mutationFn: async () =>
      apiFetch(`/reservas/${reserva.id}/cancelamento`, {
        method: 'POST',
        body: JSON.stringify({ motivo: motivo.trim() }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservas'] });
      void client.invalidateQueries({ queryKey: ['leitos'] });
      toast.success('Reserva cancelada (RF26).');
      aoFechar(true);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao cancelar.');
    },
  });

  function enviar(evento: FormEvent): void {
    evento.preventDefault();
    if (motivo.trim() === '') {
      toast.error('Informe o motivo do cancelamento (RF26).');
      return;
    }
    void cancelar.mutateAsync();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Cancelar reserva</DialogTitle>
          <DialogDescription>
            Cancelamento só pelo NIR, com motivo (RF26). O leito associado fica livre para novas
            reservas, mantendo o estado atual.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="cancel-motivo">Motivo</Label>
            <Input
              id="cancel-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: alta antecipada, paciente internou em outro setor"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
              Manter reserva
            </Button>
            <Button type="submit" variant="destructive" disabled={cancelar.isPending}>
              {cancelar.isPending ? 'Cancelando...' : 'Cancelar reserva'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinhaReserva({
  reserva,
  estadoLeito,
  agora,
  aoEditar,
  aoDefinirLeito,
  aoCancelar,
}: {
  reserva: Reserva;
  estadoLeito: string | null;
  agora: Date;
  aoEditar: (r: Reserva) => void;
  aoDefinirLeito: (r: Reserva, modo: 'associar' | 'trocar') => void;
  aoCancelar: (r: Reserva) => void;
}): ReactNode {
  const aberta = reserva.estado === 'SEM_LEITO' || reserva.estado === 'LEITO_DEFINIDO';

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{reserva.nome_paciente ?? '—'}</span>
        <span className="text-xs text-muted-foreground">
          {reserva.atendimento ?? '—'} · {reserva.medico ?? '—'}
        </span>
        {reserva.isolamento && (
          <Badge variant="destructive" className="text-xs">
            Isolamento: {reserva.isolamento}
          </Badge>
        )}
        {aberta && (
          <span className="ml-auto text-xs text-muted-foreground">
            Esperando há {formatarDecorrido(reserva.criado_em, agora)}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{reserva.setor_origem}</span>
        <span>·</span>
        <span>{reserva.tipo_leito ?? '—'}</span>
        <span>·</span>
        <span>{reserva.convenio ?? '—'}</span>
        {reserva.observacao && (
          <>
            <span>·</span>
            <span className="italic">{reserva.observacao}</span>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {reserva.estado === 'LEITO_DEFINIDO' && (
          <>
            <Badge variant="secondary">Leito {reserva.leito}</Badge>
            {estadoLeito && <BadgeEstadoLeito estado={estadoLeito} />}
          </>
        )}
        {reserva.estado === 'ATENDIDA' && (
          <Badge variant="default">
            Atendida{' '}
            {reserva.atendida_em ? `há ${formatarDecorrido(reserva.atendida_em, agora)}` : ''}
          </Badge>
        )}
        {reserva.estado === 'CANCELADA' && (
          <Badge variant="outline">
            Cancelada{reserva.motivo_cancelamento ? ` — ${reserva.motivo_cancelamento}` : ''}
          </Badge>
        )}
        {reserva.prioridade !== null && (
          <Badge variant="outline">
            {ROTULO_PRIORIDADE[reserva.prioridade] ?? `P${reserva.prioridade}`}
          </Badge>
        )}

        {aberta && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ControlePrioridade reserva={reserva} />
            {reserva.estado === 'SEM_LEITO' ? (
              <Button size="sm" onClick={() => aoDefinirLeito(reserva, 'associar')}>
                Definir leito
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => aoDefinirLeito(reserva, 'trocar')}>
                Trocar leito
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => aoEditar(reserva)}>
              Editar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => aoCancelar(reserva)}>
              Cancelar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function SecaoGrupo({
  grupo,
  mapaLeitos,
  agora,
  aoEditar,
  aoDefinirLeito,
  aoCancelar,
}: {
  grupo: GrupoPainel;
  mapaLeitos: Map<string, Leito>;
  agora: Date;
  aoEditar: (r: Reserva) => void;
  aoDefinirLeito: (r: Reserva, modo: 'associar' | 'trocar') => void;
  aoCancelar: (r: Reserva) => void;
}): ReactNode {
  if (grupo.reservas.length === 0) return null;

  return (
    <Card className={grupo.destaque ? 'border-amber-500 dark:border-amber-500' : undefined}>
      <CardHeader className="pb-3">
        <CardTitle
          className={`text-base ${grupo.destaque ? 'text-amber-700 dark:text-amber-400' : ''}`}
        >
          {grupo.titulo}{' '}
          <span className="text-sm font-normal text-muted-foreground">
            ({grupo.reservas.length})
          </span>
        </CardTitle>
        {grupo.descricao && <CardDescription>{grupo.descricao}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {grupo.reservas.map((r) => (
          <LinhaReserva
            key={r.id}
            reserva={r}
            estadoLeito={r.leito_id ? (mapaLeitos.get(r.leito_id)?.estado ?? null) : null}
            agora={agora}
            aoEditar={aoEditar}
            aoDefinirLeito={aoDefinirLeito}
            aoCancelar={aoCancelar}
          />
        ))}
      </CardContent>
    </Card>
  );
}

export function PaginaPainel(): ReactNode {
  const navegar = useNavigate();
  // Refetch de 30 s como rede de segurança: se o socket cair (ex.: token
  // vencido na reconexão), o painel se recupera sozinho (RNF03).
  const consultaReservas = useReservas({ refetchInterval: 30_000 });
  const consultaLeitos = useLeitos(undefined, { refetchInterval: 30_000 });
  const consultaSetores = useSetores();

  useAlertasReserva(consultaReservas.data, { aoNovoPedido: true, aoLeitoPronto: true });
  useTick(30000);

  const [formulario, setFormulario] = useState<Reserva | 'novo' | null>(null);
  const [dialogoLeito, setDialogoLeito] = useState<{
    reserva: Reserva;
    modo: 'associar' | 'trocar';
  } | null>(null);
  const [cancelando, setCancelando] = useState<Reserva | null>(null);

  const reservas = consultaReservas.data ?? [];
  const mapaLeitos = useMemo(
    () => new Map((consultaLeitos.data ?? []).map((l) => [l.id, l])),
    [consultaLeitos.data],
  );
  const agora = new Date();
  const grupos = agruparPainel(reservas, agora);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Painel de reservas</h1>
          <p className="text-sm text-muted-foreground">
            Triagem, prioridade e associação de leitos (RF20–RF26), com avisos em tempo real (RF31).
          </p>
        </div>
        <Button variant="outline" className="hidden lg:inline-flex" onClick={() => navegar('/tv')}>
          <MonitorPlay className="size-4" />
          Modo TV
        </Button>
        <Button onClick={() => setFormulario('novo')}>
          <Plus className="size-4" />
          Nova reserva
        </Button>
      </div>

      <div className="flex flex-col gap-4">
        {grupos.map((grupo) => (
          <SecaoGrupo
            key={grupo.id}
            grupo={grupo}
            mapaLeitos={mapaLeitos}
            agora={agora}
            aoEditar={setFormulario}
            aoDefinirLeito={(reserva, modo) => setDialogoLeito({ reserva, modo })}
            aoCancelar={setCancelando}
          />
        ))}
        {reservas.length === 0 && (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Nenhuma reserva no momento. Novos pedidos aparecem aqui em tempo real.
            </CardContent>
          </Card>
        )}
      </div>

      {formulario && (
        <FormularioReserva
          aberto
          aoFechar={() => setFormulario(null)}
          reserva={formulario === 'novo' ? null : formulario}
          setoresDisponiveis={consultaSetores.data ?? []}
        />
      )}

      {dialogoLeito && (
        <DialogoLeito
          reserva={dialogoLeito.reserva}
          modo={dialogoLeito.modo}
          aoFechar={() => setDialogoLeito(null)}
        />
      )}

      {cancelando && (
        <DialogoCancelamento reserva={cancelando} aoFechar={() => setCancelando(null)} />
      )}
    </div>
  );
}

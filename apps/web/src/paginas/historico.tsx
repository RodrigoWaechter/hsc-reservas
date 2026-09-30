import { useState } from 'react';
import type { ReactNode } from 'react';
import { History, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHistoricoAdmin, useReserva, useReservas } from '@/lib/dados';
import { formatarDataHora, formatarDecorrido } from '@/lib/decorrido';
import { construirLinhaDoTempo } from '@/lib/logica-historico';
import { ROTULOS_FILTRO_PERIODO } from '@/lib/logica-reservas';
import { useTick } from '@/lib/tique';
import { ESTADOS_RESERVA, ROTULOS_ACAO_ADMIN, type Reserva } from '@/lib/tipos';

type Aba = 'reservas' | 'admin';

function DialogoLinhaDoTempo({
  reservaId,
  aoFechar,
}: {
  reservaId: string;
  aoFechar: () => void;
}): ReactNode {
  const consulta = useReserva(reservaId);

  if (consulta.isLoading) {
    return (
      <Dialog open onOpenChange={aoFechar}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Linha do tempo</DialogTitle>
          </DialogHeader>
          <p className="py-6 text-center text-sm text-muted-foreground">Carregando...</p>
        </DialogContent>
      </Dialog>
    );
  }
  if (!consulta.data) {
    return (
      <Dialog open onOpenChange={aoFechar}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Linha do tempo</DialogTitle>
          </DialogHeader>
          <p className="py-6 text-center text-sm text-muted-foreground">Reserva não encontrada.</p>
        </DialogContent>
      </Dialog>
    );
  }

  const { reserva } = consulta.data;
  const eventos = construirLinhaDoTempo(consulta.data);

  return (
    <Dialog open onOpenChange={aoFechar}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Linha do tempo — {reserva.nome_paciente ?? '—'} ({reserva.atendimento ?? '—'})
          </DialogTitle>
          <DialogDescription>
            {ESTADOS_RESERVA[reserva.estado]} · leito {reserva.leito ?? '—'} ·{' '}
            {reserva.setor_origem}
          </DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-3 pb-2">
          {eventos.map((evento, indice) => (
            <li key={indice} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className="mt-1 size-2 rounded-full bg-primary" />
                {indice < eventos.length - 1 && <span className="w-px flex-1 bg-border" />}
              </div>
              <div className="pb-1">
                <p className="text-sm font-medium">{evento.titulo}</p>
                {evento.detalhe && (
                  <p className="text-sm text-muted-foreground">{evento.detalhe}</p>
                )}
                <p className="text-xs text-muted-foreground">{formatarDataHora(evento.em)}</p>
              </div>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

function TabelaReservasEncerradas(): ReactNode {
  const consulta = useReservas();
  useTick(60000);
  const [busca, setBusca] = useState('');
  const [periodo, setPeriodo] = useState<'HOJE' | '7DIAS' | '30DIAS' | 'TUDO'>('30DIAS');
  const [linhaTempo, setLinhaTempo] = useState<string | null>(null);

  const agora = new Date();
  const inicioMs =
    periodo === 'HOJE'
      ? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime()
      : periodo === '7DIAS'
        ? agora.getTime() - 7 * 24 * 3600 * 1000
        : periodo === '30DIAS'
          ? agora.getTime() - 30 * 24 * 3600 * 1000
          : null;

  const termo = busca.trim().toLowerCase();
  const encerradas = (consulta.data ?? [])
    .filter((r) => r.estado === 'ATENDIDA' || r.estado === 'CANCELADA')
    .filter((r) => (inicioMs === null ? true : new Date(r.criado_em).getTime() >= inicioMs))
    .filter(
      (r) =>
        termo === '' ||
        (r.nome_paciente ?? '').toLowerCase().includes(termo) ||
        (r.atendimento ?? '').includes(termo),
    )
    .sort((a, b) => {
      const ea = a.atendida_em ?? a.cancelada_em ?? a.criado_em;
      const eb = b.atendida_em ?? b.cancelada_em ?? b.criado_em;
      return new Date(eb).getTime() - new Date(ea).getTime();
    });

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Buscar por paciente ou atendimento"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>
        <div className="w-48">
          <Select
            value={periodo}
            onValueChange={(v) => setPeriodo((v ?? '30DIAS') as typeof periodo)}
            items={ROTULOS_FILTRO_PERIODO}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="HOJE">Hoje</SelectItem>
              <SelectItem value="7DIAS">Últimos 7 dias</SelectItem>
              <SelectItem value="30DIAS">Últimos 30 dias</SelectItem>
              <SelectItem value="TUDO">Todo o período</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Paciente</TableHead>
            <TableHead className="hidden sm:table-cell">Setor</TableHead>
            <TableHead>Encerramento</TableHead>
            <TableHead className="text-right">Linha do tempo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {encerradas.map((r: Reserva) => (
            <TableRow key={r.id}>
              <TableCell>
                <p className="font-medium">{r.nome_paciente ?? '—'}</p>
                <p className="text-xs text-muted-foreground">
                  {r.atendimento ?? '—'} · {r.tipo_leito ?? '—'} · {r.convenio ?? '—'}
                </p>
              </TableCell>
              <TableCell className="hidden sm:table-cell">{r.setor_origem}</TableCell>
              <TableCell>
                <Badge variant={r.estado === 'ATENDIDA' ? 'default' : 'outline'}>
                  {ESTADOS_RESERVA[r.estado]}
                </Badge>
                <p className="mt-1 text-xs text-muted-foreground">
                  {r.estado === 'ATENDIDA'
                    ? `atendida ${formatarDecorrido(r.atendida_em, agora)} atrás`
                    : `cancelada ${formatarDecorrido(r.cancelada_em, agora)} atrás`}
                  {r.motivo_cancelamento ? ` · ${r.motivo_cancelamento}` : ''}
                </p>
              </TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" onClick={() => setLinhaTempo(r.id)}>
                  <History className="size-4" />
                  Ver
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {encerradas.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center text-muted-foreground">
                Nenhuma reserva encerrada no filtro.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {linhaTempo && (
        <DialogoLinhaDoTempo reservaId={linhaTempo} aoFechar={() => setLinhaTempo(null)} />
      )}
    </>
  );
}

function TabelaAcoesAdmin(): ReactNode {
  const consulta = useHistoricoAdmin();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Quando</TableHead>
          <TableHead>Ação</TableHead>
          <TableHead className="hidden sm:table-cell">Autor</TableHead>
          <TableHead className="hidden md:table-cell">Detalhes</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(consulta.data ?? []).map((h) => (
          <TableRow key={h.id}>
            <TableCell className="whitespace-nowrap text-xs">
              {formatarDataHora(h.ocorrido_em)}
            </TableCell>
            <TableCell>
              <Badge variant="secondary">{ROTULOS_ACAO_ADMIN[h.acao] ?? h.acao}</Badge>
              {h.motivo && <p className="mt-1 text-xs text-muted-foreground">{h.motivo}</p>}
            </TableCell>
            <TableCell className="hidden sm:table-cell text-sm">
              {h.usuario ?? h.colaboradora ?? '—'}
            </TableCell>
            <TableCell className="hidden md:table-cell max-w-80">
              <p className="truncate text-xs text-muted-foreground">
                {h.dados_alterados ? JSON.stringify(h.dados_alterados) : '—'}
              </p>
            </TableCell>
          </TableRow>
        ))}
        {(consulta.data ?? []).length === 0 && (
          <TableRow>
            <TableCell colSpan={4} className="text-center text-muted-foreground">
              Nenhuma ação administrativa registrada ainda (RF42).
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export function PaginaHistorico(): ReactNode {
  const [aba, setAba] = useState<Aba>('reservas');

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Histórico</h1>
        <p className="text-sm text-muted-foreground">
          Reservas encerradas com linha do tempo (RF30) e ações administrativas (RF42).
        </p>
      </div>

      <div className="mb-4 flex gap-2">
        <Button
          variant={aba === 'reservas' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setAba('reservas')}
        >
          Reservas encerradas
        </Button>
        <Button
          variant={aba === 'admin' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setAba('admin')}
        >
          Ações administrativas
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          {aba === 'reservas' ? <TabelaReservasEncerradas /> : <TabelaAcoesAdmin />}
        </CardContent>
      </Card>
    </div>
  );
}

import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/lib/auth';
import { useLeitos, useReservas, useSetores } from '@/lib/dados';
import { FormularioReserva } from '@/componentes/formulario-reserva';
import { useAlertasReserva } from '@/lib/alertas';
import { formatarDecorrido } from '@/lib/decorrido';
import {
  filtrarReservas,
  ROTULOS_FILTRO_ESTADO,
  ROTULOS_FILTRO_PERIODO,
  rotuloFiltroEstado,
  type FiltroEstado,
  type FiltroPeriodo,
} from '@/lib/logica-reservas';
import { useTick } from '@/lib/tique';
import { ESTADOS_RESERVA, type Reserva } from '@/lib/tipos';
import { BadgeEstadoLeito } from '@/components/estado-leito';

const CHAVE_PRONTOS = 'hsc.prontos-reconhecidos';

function lerReconhecidos(): string[] {
  try {
    const bruto = localStorage.getItem(CHAVE_PRONTOS);
    const lista: unknown = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function guardarReconhecidos(ids: string[]): void {
  try {
    localStorage.setItem(CHAVE_PRONTOS, JSON.stringify(ids.slice(-200)));
  } catch {
    // sem armazenamento local; aviso só persiste na sessão
  }
}

export function PaginaReservas(): ReactNode {
  const { usuario } = useAuth();
  // Refetch de 30 s como rede de segurança: se o socket cair (ex.: token
  // vencido na reconexão), a tela se recupera sozinha (RNF03).
  const consultaReservas = useReservas({ refetchInterval: 30_000 });
  const consultaSetores = useSetores();
  const consultaLeitos = useLeitos(undefined, { refetchInterval: 30_000 });

  useAlertasReserva(consultaReservas.data, { aoLeitoPronto: true });
  useTick(30000);

  const [estado, setEstado] = useState<FiltroEstado>('TODAS');
  const [periodo, setPeriodo] = useState<FiltroPeriodo>('TUDO');
  const [formulario, setFormulario] = useState<Reserva | 'novo' | null>(null);
  const [reconhecidos, setReconhecidos] = useState<string[]>(lerReconhecidos);

  const todas = consultaReservas.data ?? [];
  const leitos = consultaLeitos.data ?? [];
  const mapaLeitos = new Map(leitos.map((l) => [l.id, l]));

  const agora = new Date();
  const limitePronto = agora.getTime() - 24 * 60 * 60 * 1000;
  const prontos = todas.filter(
    (r) =>
      r.estado === 'ATENDIDA' &&
      r.atendida_em !== null &&
      new Date(r.atendida_em).getTime() >= limitePronto &&
      !reconhecidos.includes(r.id),
  );

  const visiveis = filtrarReservas(todas, estado, periodo, agora);

  const meusSetores = (consultaSetores.data ?? []).filter(
    (s) => usuario?.setores.includes(s.id) ?? false,
  );

  function reconhecer(reservaId: string): void {
    const novos = [...reconhecidos, reservaId];
    setReconhecidos(novos);
    guardarReconhecidos(novos);
  }

  function editar(reserva: Reserva): void {
    if (reserva.estado !== 'SEM_LEITO') {
      toast.info('A partir do leito definido, só o NIR altera a reserva (RN01/RF16).');
      return;
    }
    setFormulario(reserva);
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Minhas reservas</h1>
          <p className="text-sm text-muted-foreground">
            Pedidos do seu setor em tempo real (RF17). Editáveis até a definição do leito (RN01).
          </p>
        </div>
        <Button onClick={() => setFormulario('novo')} disabled={meusSetores.length === 0}>
          <Plus className="size-4" />
          Nova reserva
        </Button>
      </div>

      {prontos.length > 0 && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/40">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-200">
            <CheckCircle2 className="size-4" />
            Leito pronto para receber (RF18) — reconheça para remover o aviso:
          </p>
          {prontos.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-card px-3 py-2"
            >
              <span className="text-sm">
                <span className="font-medium">{r.nome_paciente ?? '—'}</span> (
                {r.atendimento ?? '—'}) — leito <span className="font-medium">{r.leito}</span>{' '}
                pronto há {formatarDecorrido(r.atendida_em, agora)}
              </span>
              <Button size="sm" variant="outline" onClick={() => reconhecer(r.id)}>
                Reconhecer
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 grid max-w-md gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">Estado (RF19)</span>
          <Select
            value={estado}
            onValueChange={(v) => setEstado((v ?? 'TODAS') as FiltroEstado)}
            items={ROTULOS_FILTRO_ESTADO}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                ['TODAS', 'SEM_LEITO', 'LEITO_DEFINIDO', 'ATENDIDA', 'CANCELADA'] as FiltroEstado[]
              ).map((e) => (
                <SelectItem key={e} value={e}>
                  {rotuloFiltroEstado(e)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">Período (RF19)</span>
          <Select
            value={periodo}
            onValueChange={(v) => setPeriodo((v ?? 'TUDO') as FiltroPeriodo)}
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reservas</CardTitle>
          <CardDescription>{visiveis.length} reserva(s) no filtro atual</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Paciente</TableHead>
                <TableHead className="hidden md:table-cell">Tipo / convênio</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="hidden sm:table-cell">Leito</TableHead>
                <TableHead className="text-right">Espera</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => editar(r)}>
                  <TableCell>
                    <p className="font-medium">{r.nome_paciente ?? '—'}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.atendimento ?? '—'} · {r.medico ?? '—'}
                      {r.isolamento ? ` · ${r.isolamento}` : ''}
                    </p>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {r.tipo_leito ?? '—'} · {r.convenio ?? '—'}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        r.estado === 'CANCELADA'
                          ? 'outline'
                          : r.estado === 'ATENDIDA'
                            ? 'default'
                            : 'secondary'
                      }
                    >
                      {ESTADOS_RESERVA[r.estado] ?? r.estado}
                    </Badge>
                    {r.estado === 'LEITO_DEFINIDO' && r.leito_id && (
                      <BadgeEstadoLeito
                        estado={mapaLeitos.get(r.leito_id)?.estado ?? ''}
                        className="ml-2"
                      />
                    )}
                    {r.motivo_cancelamento && r.estado === 'CANCELADA' && (
                      <p className="mt-1 max-w-48 text-xs text-muted-foreground">
                        Motivo: {r.motivo_cancelamento}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{r.leito ?? '—'}</TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">
                    {formatarDecorrido(r.criado_em, agora)}
                  </TableCell>
                </TableRow>
              ))}
              {visiveis.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Nenhuma reserva no filtro atual.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {formulario && (
        <FormularioReserva
          aberto
          aoFechar={() => setFormulario(null)}
          reserva={formulario === 'novo' ? null : formulario}
          setoresDisponiveis={meusSetores}
          setorPadrao={meusSetores.length === 1 ? meusSetores[0].id : null}
        />
      )}
    </div>
  );
}

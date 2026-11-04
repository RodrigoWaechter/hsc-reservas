import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BadgeEstadoLeito } from '@/components/estado-leito';
import { Card, CardContent } from '@/components/ui/card';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ErroApi } from '@/lib/api';
import { useLeitos, useSetores } from '@/lib/dados';
import { formatarDataHora } from '@/lib/decorrido';
import { ESTADOS_LEITO, type Leito } from '@/lib/tipos';

const ESTADOS = Object.keys(ESTADOS_LEITO);

function DialogoAjuste({
  leito,
  aoFechar,
}: {
  leito: Leito;
  aoFechar: (concluido: boolean) => void;
}): ReactNode {
  const client = useQueryClient();
  const [estado, setEstado] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');

  const ajustar = useMutation({
    mutationFn: async () =>
      apiFetch(`/leitos/${leito.id}/estado`, {
        method: 'POST',
        body: JSON.stringify({ estado, motivo: motivo.trim() }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['leitos'] });
      void client.invalidateQueries({ queryKey: ['reservas'] });
      void client.invalidateQueries({ queryKey: ['fila'] });
      toast.success(`Estado do leito ${leito.identificacao} ajustado (RF29).`);
      aoFechar(true);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao ajustar o estado.');
    },
  });

  function enviar(evento: FormEvent): void {
    evento.preventDefault();
    if (!estado) {
      toast.error('Escolha o novo estado.');
      return;
    }
    if (motivo.trim() === '') {
      toast.error('Informe o motivo do ajuste (RF29).');
      return;
    }
    void ajustar.mutateAsync();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Ajustar estado — {leito.identificacao}</DialogTitle>
          <DialogDescription>
            Estado atual: {ESTADOS_LEITO[leito.estado] ?? leito.estado}. Se o novo estado for Pronto
            e houver reserva aberta, a reserva é atendida na hora.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Novo estado</Label>
            <Select
              value={estado}
              onValueChange={(v) => setEstado(v ?? null)}
              items={ESTADOS_LEITO}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecione o estado" />
              </SelectTrigger>
              <SelectContent>
                {ESTADOS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {ESTADOS_LEITO[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ajuste-motivo">Motivo</Label>
            <Input
              id="ajuste-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: estado divergente no MV"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={ajustar.isPending}>
              {ajustar.isPending ? 'Ajustando...' : 'Ajustar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaginaConsultas(): ReactNode {
  const consultaSetores = useSetores();
  const [setorFiltro, setSetorFiltro] = useState<string | null>(null);
  const [estadoFiltro, setEstadoFiltro] = useState<string | 'TODOS'>('TODOS');
  const consulta = useLeitos(setorFiltro ?? undefined);
  const [ajustando, setAjustando] = useState<Leito | null>(null);

  const leitos = consulta.data ?? [];
  const visiveis = leitos.filter((l) => estadoFiltro === 'TODOS' || l.estado === estadoFiltro);
  const antecipados = visiveis.filter((l) => l.estado === 'PRONTO' && !l.reserva_id).length;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Consulta de leitos</h1>
        <p className="text-sm text-muted-foreground">
          Estado por setor com última atualização e reserva vinculada (RF28/HU09).
          {antecipados > 0 ? ` ${antecipados} leito(s) Pronto antecipado.` : ''}
        </p>
      </div>

      <div className="mb-4 grid max-w-lg gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">Setor</span>
          <Select
            value={setorFiltro ?? ''}
            onValueChange={(v) => setSetorFiltro(v ? v : null)}
            items={{
              '': 'Todos os setores',
              ...Object.fromEntries((consultaSetores.data ?? []).map((s) => [s.id, s.nome])),
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Todos os setores" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todos os setores</SelectItem>
              {(consultaSetores.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">Estado</span>
          <Select
            value={estadoFiltro}
            onValueChange={(v) => setEstadoFiltro(v ?? 'TODOS')}
            items={{ TODOS: 'Todos os estados', ...ESTADOS_LEITO }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODOS">Todos os estados</SelectItem>
              {ESTADOS.map((e) => (
                <SelectItem key={e} value={e}>
                  {ESTADOS_LEITO[e]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Leito</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="hidden md:table-cell">Reserva vinculada</TableHead>
                <TableHead className="hidden sm:table-cell">Última atualização</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((leito) => (
                <TableRow key={leito.id}>
                  <TableCell>
                    <p className="font-medium">{leito.identificacao}</p>
                    <p className="text-xs text-muted-foreground">{leito.setor}</p>
                  </TableCell>
                  <TableCell>
                    <BadgeEstadoLeito estado={leito.estado} />
                    {leito.estado === 'PRONTO' && !leito.reserva_id && (
                      <Badge variant="outline" className="ml-1">
                        Antecipado
                      </Badge>
                    )}
                    {!leito.ativo && (
                      <Badge variant="outline" className="ml-1">
                        Inativo
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {leito.reserva_id
                      ? `${leito.reserva_paciente} (${leito.reserva_atendimento})`
                      : '—'}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <p className="text-xs">{formatarDataHora(leito.estado_atualizado_em)}</p>
                    <p className="text-xs text-muted-foreground">
                      {leito.estado_atualizado_por_colaboradora ??
                        leito.estado_atualizado_por_nome ??
                        '—'}
                    </p>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setAjustando(leito)}>
                      Ajustar estado
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {visiveis.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Nenhum leito no filtro atual.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {ajustando && <DialogoAjuste leito={ajustando} aoFechar={() => setAjustando(null)} />}
    </div>
  );
}

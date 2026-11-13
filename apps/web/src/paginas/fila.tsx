import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LayoutDashboard, Wrench } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import { BotaoExportarTempos } from '@/componentes/exportar-tempos';
import { apiFetch, ErroApi } from '@/lib/api';
import { useExecucoesAbertas, useFila } from '@/lib/dados';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { TIPOS_LIMPEZA, type ExecucaoAberta, type ItemFila } from '@/lib/tipos';

function BadgeReserva({ item }: { item: ItemFila }): ReactNode {
  if (!item.reserva_id) return <Badge variant="outline">Sem reserva</Badge>;
  return (
    <span className="text-sm">
      {item.nome_paciente ?? '—'}
      {item.atendimento ? ` (${item.atendimento})` : ''}
      {item.isolamento ? ` · ${item.isolamento}` : ''}
    </span>
  );
}

function DialogoCorrecao({
  execucao,
  aoFechar,
}: {
  execucao: ExecucaoAberta;
  aoFechar: (concluido: boolean) => void;
}): ReactNode {
  const client = useQueryClient();
  const [tipoLimpeza, setTipoLimpeza] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');

  const corrigir = useMutation({
    mutationFn: async () =>
      apiFetch(`/execucoes/${execucao.id}/correcao`, {
        method: 'POST',
        body: JSON.stringify({
          tipoLimpeza: execucao.etapa === 'LIMPEZA' ? tipoLimpeza : undefined,
          motivo: motivo.trim(),
        }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['execucoes'] });
      void client.invalidateQueries({ queryKey: ['fila'] });
      void client.invalidateQueries({ queryKey: ['leitos'] });
      void client.invalidateQueries({ queryKey: ['reservas'] });
      toast.success('Etapa corrigida pelo NIR (RN11).');
      aoFechar(true);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao corrigir a etapa.');
    },
  });

  function enviar(evento: FormEvent): void {
    evento.preventDefault();
    if (execucao.etapa === 'LIMPEZA' && !tipoLimpeza) {
      toast.error('Escolha o tipo de limpeza (RN09).');
      return;
    }
    if (motivo.trim() === '') {
      toast.error('Informe o motivo da correção (RN11).');
      return;
    }
    void corrigir.mutateAsync();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Corrigir etapa do leito {execucao.leito}</DialogTitle>
          <DialogDescription>
            Registra o fim da etapa aberta e ajusta o estado do leito (RN11). A correção fica no
            histórico com o motivo.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          {execucao.etapa === 'LIMPEZA' && (
            <div className="flex flex-col gap-2">
              <Label>Tipo de limpeza</Label>
              <Select
                value={tipoLimpeza}
                onValueChange={(v) => setTipoLimpeza(v ?? null)}
                items={TIPOS_LIMPEZA}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TIPOS_LIMPEZA).map(([valor, rotulo]) => (
                    <SelectItem key={valor} value={valor}>
                      {rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="correcao-motivo">Motivo</Label>
            <Input
              id="correcao-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: colaboradora encerrou o turno sem registrar"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={corrigir.isPending}>
              {corrigir.isPending ? 'Corrigindo...' : 'Corrigir etapa'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaginaFila(): ReactNode {
  const navegar = useNavigate();
  const consultaFila = useFila();
  const consultaExecucoes = useExecucoesAbertas();
  useTick(30000);

  const [corrigindo, setCorrigindo] = useState<ExecucaoAberta | null>(null);

  const agora = new Date();
  const itens = consultaFila.data ?? [];
  const aLimpar = itens
    .filter((i) => i.estado === 'SUJO')
    .sort((a, b) => (a.prioridade ?? 4) - (b.prioridade ?? 4));
  const aVestir = itens
    .filter((i) => i.estado === 'LIMPO')
    .sort((a, b) => (a.prioridade ?? 4) - (b.prioridade ?? 4));
  const abertas = (consultaExecucoes.data ?? [])
    .slice()
    .sort((a, b) => new Date(a.inicio_em).getTime() - new Date(b.inicio_em).getTime());

  function linhaFila(item: ItemFila): ReactNode {
    return (
      <div key={item.leito_id} className="flex flex-wrap items-center gap-2 rounded-md border p-3">
        <div className="min-w-0">
          <p className="font-medium">
            {item.leito}
            <span className="ml-2 text-sm text-muted-foreground">{item.setor}</span>
          </p>
          <BadgeReserva item={item} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {item.prioridade !== null && <Badge variant="outline">{`P${item.prioridade}`}</Badge>}
          {item.tipo_leito && <Badge variant="secondary">{item.tipo_leito}</Badge>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <h1 className="text-xl font-semibold">Fila de trabalho</h1>
          <p className="text-sm text-muted-foreground">
            Leitos a limpar e a vestir, com e sem reserva, em tempo real (RF32).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="hidden lg:inline-flex"
            onClick={() => navegar('/tv/leitos')}
          >
            <LayoutDashboard className="size-4" />
            Quadro de leitos
          </Button>
          <BotaoExportarTempos />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              A limpar{' '}
              <span className="text-sm font-normal text-muted-foreground">({aLimpar.length})</span>
            </CardTitle>
            <CardDescription>Leitos Sujos — carrinho de higienização (RF33)</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {aLimpar.map((item) => linhaFila(item))}
            {aLimpar.length === 0 && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                Nenhum leito Sujo na fila.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              A vestir{' '}
              <span className="text-sm font-normal text-muted-foreground">({aVestir.length})</span>
            </CardTitle>
            <CardDescription>Leitos Limpos — camareira (RF35)</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {aVestir.map((item) => linhaFila(item))}
            {aVestir.length === 0 && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                Nenhum leito Limpo na fila.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Em andamento{' '}
              <span className="text-sm font-normal text-muted-foreground">({abertas.length})</span>
            </CardTitle>
            <CardDescription>Etapas abertas de limpeza e vestir</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {abertas.map((exec) => (
              <div
                key={exec.id}
                className="flex flex-wrap items-center gap-2 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {exec.leito}
                    <Badge variant="secondary" className="ml-2">
                      {exec.etapa === 'LIMPEZA' ? 'Em limpeza' : 'Em arrumação'}
                    </Badge>
                    {exec.entrada_manual && (
                      <Badge variant="outline" className="ml-2 text-xs">
                        Manual
                      </Badge>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {exec.colaboradora ?? exec.inicio_por_nome ?? '—'}
                    {exec.reserva_id
                      ? ` · ${exec.nome_paciente ?? '—'}${exec.atendimento ? ` (${exec.atendimento})` : ''}`
                      : ' · sem demanda'}
                    {' · iniciada há '}
                    {formatarDecorrido(exec.inicio_em, agora)}
                  </p>
                </div>
                <Button
                  className="ml-auto"
                  size="sm"
                  variant="outline"
                  onClick={() => setCorrigindo(exec)}
                >
                  <Wrench className="size-4" />
                  Corrigir
                </Button>
              </div>
            ))}
            {abertas.length === 0 && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                Nenhuma etapa em andamento.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {corrigindo && <DialogoCorrecao execucao={corrigindo} aoFechar={() => setCorrigindo(null)} />}
    </div>
  );
}

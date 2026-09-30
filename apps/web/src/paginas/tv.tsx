import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { MonitorOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FaixaOffline } from '@/componentes/faixa-offline';
import { useLeitos, useReservas, useInvalidacaoTempoReal } from '@/lib/dados';
import { agruparPainel } from '@/lib/logica-reservas';
import { useTick } from '@/lib/tique';
import { ROTULO_PRIORIDADE, type Leito } from '@/lib/tipos';
import { BadgeEstadoLeito } from '@/components/estado-leito';

function ColunaTV({
  grupo,
  mapaLeitos,
  agora,
}: {
  grupo: ReturnType<typeof agruparPainel>[number];
  mapaLeitos: Map<string, Leito>;
  agora: Date;
}): ReactNode {
  return (
    <Card className="flex min-h-0 flex-col">
      <CardHeader className="pb-2">
        <CardTitle
          className={`text-2xl ${grupo.destaque ? 'text-amber-600 dark:text-amber-400' : ''}`}
        >
          {grupo.titulo} ({grupo.reservas.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {grupo.reservas.map((r) => (
          <div key={r.id} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-semibold">{r.nome_paciente ?? '—'}</span>
              {r.isolamento && (
                <Badge variant="destructive" className="text-base">
                  Isolamento
                </Badge>
              )}
              {r.prioridade !== null && (
                <Badge variant="outline" className="text-base">
                  {ROTULO_PRIORIDADE[r.prioridade] ?? `P${r.prioridade}`}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-lg text-muted-foreground">
              {r.setor_origem} · {r.tipo_leito ?? '—'} · {r.convenio ?? '—'}
            </p>
            <p className="text-base text-muted-foreground">
              {r.estado === 'LEITO_DEFINIDO'
                ? `Leito ${r.leito}`
                : r.estado === 'SEM_LEITO'
                  ? `Esperando há ${Math.max(0, Math.floor((agora.getTime() - new Date(r.criado_em).getTime()) / 60000))} min`
                  : ''}
              {r.estado === 'LEITO_DEFINIDO' && r.leito_id && mapaLeitos.has(r.leito_id) && (
                <>
                  {' — '}
                  <BadgeEstadoLeito
                    estado={mapaLeitos.get(r.leito_id)?.estado ?? ''}
                    className="h-7 align-middle text-base"
                  />
                </>
              )}
            </p>
          </div>
        ))}
        {grupo.reservas.length === 0 && (
          <p className="py-6 text-center text-lg text-muted-foreground">Nenhuma reserva</p>
        )}
      </CardContent>
    </Card>
  );
}

export function PaginaTV(): ReactNode {
  const navegar = useNavigate();
  const consultaReservas = useReservas({ refetchInterval: 30000 });
  const consultaLeitos = useLeitos(undefined, { refetchInterval: 30000 });
  useInvalidacaoTempoReal();
  useTick(30000);

  const mapaLeitos = useMemo(
    () => new Map((consultaLeitos.data ?? []).map((l) => [l.id, l])),
    [consultaLeitos.data],
  );
  const agora = new Date();
  const grupos = agruparPainel(consultaReservas.data ?? [], agora);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background p-4">
      <FaixaOffline />
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Painel de reservas — modo TV</h1>
          <p className="text-lg text-muted-foreground">
            Somente visualização. Atualiza automaticamente (RF21).
          </p>
        </div>
        <Button variant="outline" size="lg" onClick={() => navegar(-1)}>
          <MonitorOff className="size-5" />
          Sair do modo TV
        </Button>
      </header>
      <div className="grid h-[calc(100vh-7rem)] grid-cols-1 gap-4 overflow-hidden md:grid-cols-2 xl:grid-cols-5">
        {grupos.map((grupo) => (
          <ColunaTV key={grupo.id} grupo={grupo} mapaLeitos={mapaLeitos} agora={agora} />
        ))}
      </div>
    </div>
  );
}

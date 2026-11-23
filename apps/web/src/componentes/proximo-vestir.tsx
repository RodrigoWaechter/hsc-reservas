import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useSituacaoLeitos } from '@/componentes/situacao-leitos-comum';
import { ordenarLeitos } from '@/lib/logica-situacao';
import { ROTULO_PRIORIDADE } from '@/lib/tipos';

export function ProximoVestir({
  colaboradorId,
  ocupado,
}: {
  colaboradorId: string;
  ocupado: boolean;
}): ReactNode {
  const consulta = useSituacaoLeitos();
  const proximo = (consulta.data ?? [])
    .filter((l) => l.estado === 'LIMPO' && l.demanda_camareira_id === colaboradorId)
    .sort(ordenarLeitos)[0];

  return (
    <div className="mx-auto w-full max-w-md rounded-xl border bg-card p-3 md:max-w-xl">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <BellRing className="size-4" />
        Próximo leito
      </p>
      {ocupado ? (
        <p className="text-sm text-muted-foreground">
          Finalize o vestir em andamento para ver o próximo leito.
        </p>
      ) : !proximo ? (
        <p className="text-sm text-muted-foreground">
          Nenhum leito assumido. Assuma um leito em{' '}
          <Link to="/demandas" className="font-medium text-foreground underline">
            Demandas
          </Link>
          .
        </p>
      ) : (
        <div className="rounded-md border border-l-4 border-l-sky-500 p-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl leading-tight font-semibold">{proximo.leito}</span>
            <span className="text-sm text-muted-foreground">{proximo.setor}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Vá até o leito e leia o QR para começar.
          </p>
          {(proximo.prioridade !== null || proximo.isolamento) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {proximo.prioridade !== null && (
                <Badge variant="outline">
                  {ROTULO_PRIORIDADE[proximo.prioridade] ?? `P${proximo.prioridade}`}
                </Badge>
              )}
              {proximo.isolamento && (
                <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                  Isolamento: {proximo.isolamento}
                </Badge>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

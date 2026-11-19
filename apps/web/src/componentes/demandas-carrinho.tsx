import type { ReactNode } from 'react';
import { BellRing } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ROTULO_PRIORIDADE, type DemandaCarrinho } from '@/lib/tipos';

export function DemandasCarrinho({ demandas }: { demandas: DemandaCarrinho[] }): ReactNode {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <BellRing className="size-4" />
        Leitos para este carrinho ({demandas.length})
      </p>
      {demandas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum leito enviado pelas camareiras.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {demandas.map((d) => (
            <li key={d.id} className="rounded-md border border-l-4 border-l-red-700 p-2">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-lg leading-tight font-semibold">{d.leito}</span>
                <span className="text-xs text-muted-foreground">
                  {d.setor}
                  {d.designada_por ? ` · enviado por ${d.designada_por}` : ''}
                </span>
              </div>
              {(d.prioridade !== null || d.isolamento || d.reserva_observacao) && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {d.prioridade !== null && (
                    <Badge variant="outline">
                      {ROTULO_PRIORIDADE[d.prioridade] ?? `P${d.prioridade}`}
                    </Badge>
                  )}
                  {d.isolamento && (
                    <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                      Isolamento: {d.isolamento}
                    </Badge>
                  )}
                  {d.reserva_observacao && (
                    <span className="text-xs text-muted-foreground">{d.reserva_observacao}</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import type { ReactNode } from 'react';
import { BellRing } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { ROTULO_PRIORIDADE, type DemandaCarrinho } from '@/lib/tipos';

export function DemandasCarrinho({
  demanda,
  ocupado,
}: {
  demanda: DemandaCarrinho | undefined;
  ocupado: boolean;
}): ReactNode {
  useTick(30000);
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <BellRing className="size-4" />
        Próximo leito
      </p>
      {!demanda ? (
        <p className="text-sm text-muted-foreground">
          {ocupado
            ? 'Finalize a limpeza em andamento para ver o próximo leito.'
            : 'Nenhum leito enviado pelas camareiras.'}
        </p>
      ) : (
        <div className="rounded-md border border-l-4 border-l-red-700 p-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl leading-tight font-semibold">{demanda.leito}</span>
            <span className="text-sm text-muted-foreground">{demanda.setor}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Enviado{demanda.designada_por ? ` por ${demanda.designada_por}` : ''} há{' '}
            {formatarDecorrido(demanda.criado_em, new Date())}. Vá até o leito e leia o QR para
            começar.
          </p>
          {(demanda.prioridade !== null || demanda.isolamento || demanda.reserva_observacao) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {demanda.prioridade !== null && (
                <Badge variant="outline">
                  {ROTULO_PRIORIDADE[demanda.prioridade] ?? `P${demanda.prioridade}`}
                </Badge>
              )}
              {demanda.isolamento && (
                <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                  Isolamento: {demanda.isolamento}
                </Badge>
              )}
              {demanda.reserva_observacao && (
                <span className="text-xs text-muted-foreground">{demanda.reserva_observacao}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { MonitorOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FaixaOffline } from '@/componentes/faixa-offline';
import {
  COR_ESTADO,
  ORDEM_ESTADOS,
  lerSetorSalvo,
  ordenarLeitos,
  salvarSetor,
  useSituacaoLeitos,
  type Estado,
} from '@/componentes/situacao-leitos-comum';
import { useInvalidacaoTempoReal } from '@/lib/dados';
import { CronometroMeta } from '@/componentes/cronometro-meta';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';
import { ESTADOS_LEITO, TIPOS_LIMPEZA, type SituacaoLeito } from '@/lib/tipos';

const QUEM_ATUA: Record<Estado, string> = {
  SUJO: 'Aguardando higienização',
  EM_LIMPEZA: 'Higienização',
  LIMPO: 'Aguardando camareira',
  EM_ARRUMACAO: 'Camareira',
  PRONTO: 'Aguardando paciente',
};

function CartaoTV({ item, agora }: { item: SituacaoLeito; agora: Date }): ReactNode {
  const detalhes = [item.tipo_leito, item.convenio, item.origem ? `de ${item.origem}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={cn('rounded-lg border border-l-8 bg-card p-3', COR_ESTADO[item.estado].borda)}>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight">{item.leito}</span>
        {item.prioridade !== null && (
          <span className="rounded bg-foreground px-1.5 py-0.5 text-sm font-bold text-background">
            P{item.prioridade}
          </span>
        )}
        {item.estado_atualizado_em && (
          <span className="ml-auto text-lg font-semibold tabular-nums">
            {formatarDecorrido(item.estado_atualizado_em, agora)}
          </span>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {item.setor}
        {item.descricao_acomodacao ? ` · ${item.descricao_acomodacao}` : ''}
      </p>
      {item.reserva_id ? (
        <p className="mt-1 text-base font-medium">Reservado{detalhes ? `: ${detalhes}` : ''}</p>
      ) : (
        <p className="mt-1 text-base text-muted-foreground">Sem reserva</p>
      )}
      {(item.isolamento || item.reserva_observacao) && (
        <p className="mt-1 rounded bg-amber-100 px-2 py-0.5 text-base font-medium text-amber-900">
          {[item.isolamento ? `Isolamento: ${item.isolamento}` : null, item.reserva_observacao]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {item.etapa_aberta && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-base">
          {item.etapa_responsavel && <span>{item.etapa_responsavel}</span>}
          {item.etapa_inicio_em && (
            <CronometroMeta inicio={item.etapa_inicio_em} metaMinutos={item.etapa_meta_minutos} />
          )}
        </div>
      )}
      {item.estado === 'LIMPO' && item.ultima_limpeza_tipo && (
        <p className="mt-1 text-sm text-muted-foreground">
          {TIPOS_LIMPEZA[item.ultima_limpeza_tipo] ?? item.ultima_limpeza_tipo}
        </p>
      )}
    </div>
  );
}

export function PaginaTvLeitos(): ReactNode {
  useInvalidacaoTempoReal();
  useTick(30000);
  const navegar = useNavigate();
  const agora = new Date();
  const consulta = useSituacaoLeitos();
  const [setor, setSetor] = useState<string>(lerSetorSalvo);

  const todos = useMemo(() => consulta.data ?? [], [consulta.data]);
  const setores = useMemo(
    () =>
      [...new Map(todos.map((l) => [l.setor_id, l.setor])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [todos],
  );
  const setorValido = setor === 'todos' || setores.some(([id]) => id === setor) ? setor : 'todos';
  const doSetor = todos.filter((l) => setorValido === 'todos' || l.setor_id === setorValido);

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-muted p-4">
      <FaixaOffline />
      <header className="mb-3 flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold">Situação dos leitos</h1>
          <p className="text-lg text-muted-foreground">
            Do Sujo ao Pronto · atualiza em tempo real
          </p>
        </div>
        <span className="text-3xl font-semibold tabular-nums">
          {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
        {setores.length > 1 && (
          <select
            aria-label="Setor"
            className="h-11 rounded-md border border-input bg-background px-3 text-base"
            value={setorValido}
            onChange={(e) => {
              setSetor(e.target.value);
              salvarSetor(e.target.value);
            }}
          >
            <option value="todos">Todos os setores</option>
            {setores.map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        )}
        <Button variant="outline" size="lg" onClick={() => navegar(-1)}>
          <MonitorOff className="size-5" />
          Sair do modo TV
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-5 gap-3">
        {ORDEM_ESTADOS.map((estado) => {
          const itens = doSetor.filter((l) => l.estado === estado).sort(ordenarLeitos);
          return (
            <section key={estado} className="flex min-h-0 flex-col rounded-xl bg-background p-3">
              <div className="mb-2 flex items-center gap-2 border-b pb-2">
                <span className={cn('size-4 rounded-full', COR_ESTADO[estado].ponto)} />
                <h2 className="text-2xl font-bold">{ESTADOS_LEITO[estado]}</h2>
                <span
                  className={cn(
                    'ml-auto rounded-full px-3 py-0.5 text-xl font-bold',
                    COR_ESTADO[estado].selo,
                  )}
                >
                  {itens.length}
                </span>
              </div>
              <p className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                {QUEM_ATUA[estado]}
              </p>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
                {itens.map((item) => (
                  <CartaoTV key={item.leito_id} item={item} agora={agora} />
                ))}
                {itens.length === 0 && (
                  <p className="py-6 text-center text-base text-muted-foreground">Nenhum leito</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

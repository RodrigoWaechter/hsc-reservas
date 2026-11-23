import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, TriangleAlert, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CronometroMeta } from '@/componentes/cronometro-meta';
import { BotaoExportarTempos } from '@/componentes/exportar-tempos';
import { useAuth } from '@/lib/auth';
import { formatarDecorrido } from '@/lib/decorrido';
import {
  COR_ESTADO,
  ORDEM_ESTADOS,
  lerSetorSalvo,
  ordenarLeitos,
  salvarSetor,
  useSituacaoLeitos,
  type Estado,
} from '@/componentes/situacao-leitos-comum';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';
import { ESTADOS_LEITO, ROTULO_PRIORIDADE, TIPOS_LIMPEZA, type SituacaoLeito } from '@/lib/tipos';

/** Cartão de um leito. `semMeta` esconde o cronômetro da meta (visão da camareira em Demandas). */
export function CartaoLeito({
  item,
  agora,
  semMeta = false,
  semTempo = false,
}: {
  item: SituacaoLeito;
  agora: Date;
  semMeta?: boolean;
  /** Esconde o "há X" do estado (Demandas › Todos os leitos, nas etapas em andamento). */
  semTempo?: boolean;
}): ReactNode {
  const cor = COR_ESTADO[item.estado];
  const detalhesReserva = [
    item.tipo_leito,
    item.convenio,
    item.origem ? `vem de ${item.origem}` : null,
  ].filter(Boolean);

  return (
    <li className={cn('rounded-md border border-l-4 bg-card p-3', cor.borda)}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-tight font-semibold">{item.leito}</p>
          <p className="text-xs text-muted-foreground">
            {item.setor}
            {item.descricao_acomodacao ? ` · ${item.descricao_acomodacao}` : ''}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', cor.selo)}>
            {ESTADOS_LEITO[item.estado]}
          </span>
          {item.estado_atualizado_em && !semTempo && (
            <span className="text-xs text-muted-foreground">
              há {formatarDecorrido(item.estado_atualizado_em, agora)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {item.reserva_id ? (
          <>
            {item.prioridade !== null && (
              <Badge variant="outline">
                {ROTULO_PRIORIDADE[item.prioridade] ?? `P${item.prioridade}`}
              </Badge>
            )}
            <span className="text-sm">
              Reservado{detalhesReserva.length ? `: ${detalhesReserva.join(' · ')}` : ''}
            </span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">Sem reserva</span>
        )}
      </div>

      {(item.isolamento || item.reserva_observacao) && (
        <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-sm text-amber-900">
          {item.isolamento ? `Isolamento: ${item.isolamento}` : ''}
          {item.isolamento && item.reserva_observacao ? ' · ' : ''}
          {item.reserva_observacao ?? ''}
        </p>
      )}

      {item.etapa_aberta && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
          <span>
            {item.etapa_aberta === 'LIMPEZA' ? 'Limpeza' : 'Vestir'}
            {item.etapa_responsavel ? ` com ${item.etapa_responsavel}` : ''}
          </span>
          {item.etapa_inicio_em && !semMeta && (
            <CronometroMeta
              inicio={item.etapa_inicio_em}
              metaMinutos={item.etapa_meta_minutos}
              tamanho="pequeno"
            />
          )}
        </div>
      )}

      {item.estado === 'PRONTO' && item.nao_conformes_pendentes > 0 && (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-red-700">
          <TriangleAlert className="size-4" />
          {item.nao_conformes_pendentes === 1
            ? '1 item não conforme no checklist'
            : `${item.nao_conformes_pendentes} itens não conformes no checklist`}
        </p>
      )}

      {item.estado === 'PRONTO' && item.manutencao_pendente && (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-amber-700">
          <Wrench className="size-4" />
          Item marcado para manutenção no checklist
        </p>
      )}

      {item.estado === 'LIMPO' && item.ultima_limpeza_tipo && (
        <p className="mt-1.5 text-sm text-muted-foreground">
          {TIPOS_LIMPEZA[item.ultima_limpeza_tipo] ?? item.ultima_limpeza_tipo} concluída
        </p>
      )}
    </li>
  );
}

export function PaginaSituacaoLeitos(): ReactNode {
  useTick(30000);
  const agora = new Date();
  const [setor, setSetor] = useState<string>(lerSetorSalvo);
  const [estado, setEstado] = useState<Estado | 'TODOS'>('TODOS');

  const navegar = useNavigate();
  const { usuario } = useAuth();
  const podeExportar = usuario?.perfil !== 'CAMAREIRA';
  const consulta = useSituacaoLeitos();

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

  const contagem = Object.fromEntries(
    ORDEM_ESTADOS.map((e) => [e, doSetor.filter((l) => l.estado === e).length]),
  ) as Record<Estado, number>;

  const grupos = ORDEM_ESTADOS.filter((e) => estado === 'TODOS' || e === estado).map(
    (e) => [e, doSetor.filter((l) => l.estado === e).sort(ordenarLeitos)] as const,
  );

  function escolherSetor(valor: string): void {
    setSetor(valor);
    salvarSetor(valor);
  }

  return (
    <div className="ampliar-toque mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <h1 className="text-xl font-semibold">Situação dos leitos</h1>
          <p className="text-sm text-muted-foreground">
            Do Sujo ao Pronto, em tempo real. Leitos reservados e com prioridade aparecem primeiro.
          </p>
        </div>
        <Button
          variant="outline"
          className="hidden lg:inline-flex"
          onClick={() => navegar('/tv/leitos')}
        >
          <LayoutDashboard className="size-4" />
          Quadro de leitos
        </Button>
        {podeExportar && <BotaoExportarTempos />}
      </div>

      {setores.length > 1 && (
        <select
          aria-label="Setor"
          className="mb-3 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={setorValido}
          onChange={(e) => escolherSetor(e.target.value)}
        >
          <option value="todos">Todos os setores</option>
          {setores.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(['TODOS', ...ORDEM_ESTADOS] as const).map((e) => {
          const ativo = estado === e;
          const n = e === 'TODOS' ? doSetor.length : contagem[e];
          return (
            <button
              key={e}
              type="button"
              aria-pressed={ativo}
              onClick={() => setEstado(e)}
              className={cn(
                'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium',
                ativo ? 'border-foreground bg-foreground text-background' : 'bg-background',
              )}
            >
              {e !== 'TODOS' && <span className={cn('size-2 rounded-full', COR_ESTADO[e].ponto)} />}
              {e === 'TODOS' ? 'Todos' : ESTADOS_LEITO[e]}
              <span className={cn('text-xs', ativo ? 'opacity-80' : 'text-muted-foreground')}>
                {n}
              </span>
            </button>
          );
        })}
      </div>

      {consulta.isLoading && (
        <p className="py-6 text-center text-sm text-muted-foreground">Carregando…</p>
      )}

      <div className="flex flex-col gap-5">
        {grupos.map(([e, itens]) =>
          itens.length === 0 && estado === 'TODOS' ? null : (
            <section key={e}>
              {estado === 'TODOS' && (
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <span className={cn('size-2.5 rounded-full', COR_ESTADO[e].ponto)} />
                  {ESTADOS_LEITO[e]}
                  <span className="font-normal text-muted-foreground">({itens.length})</span>
                </h2>
              )}
              {itens.length === 0 ? (
                <Card>
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    Nenhum leito {ESTADOS_LEITO[e].toLowerCase()} agora.
                  </CardContent>
                </Card>
              ) : (
                <ul className="flex flex-col gap-2">
                  {itens.map((item) => (
                    <CartaoLeito key={item.leito_id} item={item} agora={agora} />
                  ))}
                </ul>
              )}
            </section>
          ),
        )}
      </div>
    </div>
  );
}

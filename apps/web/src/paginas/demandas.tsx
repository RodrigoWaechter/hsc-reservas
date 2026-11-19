import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FaixaCracha, IdentificarCracha, useCrachaSessao } from '@/componentes/identificar-cracha';
import {
  COR_ESTADO,
  lerSetorSalvo,
  ordenarLeitos,
  salvarSetor,
  useSituacaoLeitos,
} from '@/componentes/situacao-leitos-comum';
import { apiFetch, ErroApi } from '@/lib/api';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';
import { ROTULO_PRIORIDADE, type Carrinho, type SituacaoLeito } from '@/lib/tipos';

function normalizar(valor: string): string {
  return valor.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function mensagemDeErro(excecao: unknown): string {
  return excecao instanceof ErroApi ? excecao.mensagem : 'Falha de comunicação. Tente de novo.';
}

function SelosReserva({ item }: { item: SituacaoLeito }): ReactNode {
  if (!item.reserva_id) return null;
  return (
    <>
      {item.prioridade !== null && (
        <Badge variant="outline">
          {ROTULO_PRIORIDADE[item.prioridade] ?? `P${item.prioridade}`}
        </Badge>
      )}
      <Badge variant="secondary">Reservado</Badge>
      {item.isolamento && (
        <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
          Isolamento: {item.isolamento}
        </Badge>
      )}
    </>
  );
}

function Linha({
  item,
  agora,
  children,
}: {
  item: SituacaoLeito;
  agora: Date;
  children: ReactNode;
}): ReactNode {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-md border border-l-4 bg-card p-3',
        COR_ESTADO[item.estado].borda,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg leading-tight font-semibold">{item.leito}</span>
          <span className="text-xs text-muted-foreground">
            {item.setor}
            {item.estado_atualizado_em
              ? ` · há ${formatarDecorrido(item.estado_atualizado_em, agora)}`
              : ''}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <SelosReserva item={item} />
        </div>
      </div>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        {children}
      </div>
    </li>
  );
}

export function PaginaDemandas(): ReactNode {
  const client = useQueryClient();
  useTick(30000);
  const agora = new Date();
  const [cracha, setCracha] = useCrachaSessao('hsc.vestir.cracha');
  const [setor, setSetor] = useState(lerSetorSalvo);
  const [escolher, setEscolher] = useState<SituacaoLeito | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aba, setAba] = useState<'VESTIR' | 'LIMPAR'>('VESTIR');
  const [texto, setTexto] = useState('');
  const [soReservados, setSoReservados] = useState(false);
  const [filtroResponsavel, setFiltroResponsavel] = useState<'todos' | 'sem' | 'meus'>('todos');
  const consulta = useSituacaoLeitos();
  const carrinhos = useQuery({
    queryKey: ['demandas', 'carrinhos'],
    queryFn: () => apiFetch<Carrinho[]>('/demandas/carrinhos'),
  });

  const leitos = consulta.data ?? [];
  const setores = useMemo(
    () =>
      [...new Map(leitos.map((l) => [l.setor_id, l.setor])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [leitos],
  );
  const busca = normalizar(texto);
  const filtrados = leitos.filter(
    (l) =>
      (!setor || l.setor_id === setor) &&
      (!busca || normalizar(l.leito).includes(busca)) &&
      (!soReservados || l.reserva_id !== null) &&
      (filtroResponsavel === 'todos' ||
        (filtroResponsavel === 'sem' && !l.demanda_id) ||
        (filtroResponsavel === 'meus' && l.demanda_camareira_id === cracha?.id)),
  );
  const paraLimpar = filtrados.filter((l) => l.estado === 'SUJO').sort(ordenarLeitos);
  const paraVestir = filtrados.filter((l) => l.estado === 'LIMPO').sort(ordenarLeitos);
  const lista = aba === 'VESTIR' ? paraVestir : paraLimpar;

  async function enviar(caminho: string, corpo: object, sucesso: string): Promise<void> {
    setOcupado(true);
    try {
      await apiFetch(caminho, { method: 'POST', body: JSON.stringify(corpo) });
      toast.success(sucesso);
      void client.invalidateQueries({ queryKey: ['leitos'] });
    } catch (excecao) {
      toast.error(mensagemDeErro(excecao));
    } finally {
      setOcupado(false);
    }
  }

  if (!cracha) {
    return <IdentificarCracha funcao="CAMAREIRA" aoIdentificar={setCracha} />;
  }

  return (
    <div className="ampliar-toque mx-auto flex max-w-3xl flex-col gap-4">
      <FaixaCracha cracha={cracha} legenda="Demandas" aoTrocar={() => setCracha(null)} />

      <div>
        <h1 className="text-xl font-semibold">Demandas</h1>
        <p className="text-sm text-muted-foreground">
          Assuma os leitos limpos que vai vestir e mande os sujos para um carrinho. Reservados
          aparecem primeiro.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Buscar leito"
            placeholder="Buscar leito (ex.: 213)"
            className="h-10 pl-9"
            value={texto}
            inputMode="search"
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
        <select
          aria-label="Setor"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={setor}
          onChange={(e) => {
            setSetor(e.target.value);
            salvarSetor(e.target.value);
          }}
        >
          <option value="">Todos os setores</option>
          {setores.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['VESTIR', 'Para vestir', paraVestir.length],
            ['LIMPAR', 'Para limpar', paraLimpar.length],
          ] as const
        ).map(([valor, rotulo, n]) => (
          <Button
            key={valor}
            variant={aba === valor ? 'default' : 'outline'}
            className="h-11 text-base"
            onClick={() => setAba(valor)}
          >
            {rotulo} ({n})
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['todos', 'Todos'],
            ['sem', aba === 'VESTIR' ? 'Sem camareira' : 'Sem carrinho'],
            ['meus', aba === 'VESTIR' ? 'Comigo' : 'Designados por mim'],
          ] as const
        ).map(([valor, rotulo]) => (
          <Button
            key={valor}
            size="sm"
            variant={filtroResponsavel === valor ? 'secondary' : 'ghost'}
            className={cn(
              'rounded-full border',
              filtroResponsavel === valor && 'border-foreground',
            )}
            onClick={() => setFiltroResponsavel(valor)}
          >
            {rotulo}
          </Button>
        ))}
        <Button
          size="sm"
          variant={soReservados ? 'secondary' : 'ghost'}
          className={cn('rounded-full border', soReservados && 'border-foreground')}
          onClick={() => setSoReservados((v) => !v)}
        >
          Só reservados
        </Button>
      </div>

      {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando leitos…</p>}
      {!consulta.isLoading && lista.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum leito com esses filtros.</p>
      )}

      <ul className="flex flex-col gap-2">
        {aba === 'VESTIR' &&
          paraVestir.map((item) => {
            const minha = item.demanda_camareira_id === cracha.id;
            return (
              <Linha key={item.leito_id} item={item} agora={agora}>
                {item.demanda_id ? (
                  <>
                    <span className={cn('text-sm', minha && 'font-semibold')}>
                      {minha ? 'Com você' : `Com ${item.demanda_camareira ?? '—'}`}
                    </span>
                    {minha && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={ocupado}
                        onClick={() =>
                          void enviar(
                            `/demandas/${item.demanda_id}/cancelar`,
                            { colaboradorToken: cracha.qrToken },
                            `Leito ${item.leito} liberado`,
                          )
                        }
                      >
                        Liberar
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    size="sm"
                    disabled={ocupado}
                    onClick={() =>
                      void enviar(
                        '/demandas/vestir',
                        { leitoId: item.leito_id, colaboradorToken: cracha.qrToken },
                        `Leito ${item.leito} é seu`,
                      )
                    }
                  >
                    Assumir
                  </Button>
                )}
              </Linha>
            );
          })}
        {aba === 'LIMPAR' &&
          paraLimpar.map((item) => (
            <Linha key={item.leito_id} item={item} agora={agora}>
              {item.demanda_id ? (
                <>
                  <span className="text-sm">
                    <span className="font-semibold">{item.demanda_carrinho}</span>
                    {item.demanda_camareira ? ` · por ${item.demanda_camareira}` : ''}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={ocupado}
                    onClick={() => setEscolher(item)}
                  >
                    Trocar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={ocupado}
                    onClick={() =>
                      void enviar(
                        `/demandas/${item.demanda_id}/cancelar`,
                        { colaboradorToken: cracha.qrToken },
                        `Leito ${item.leito} tirado do carrinho`,
                      )
                    }
                  >
                    Remover
                  </Button>
                </>
              ) : (
                <Button size="sm" disabled={ocupado} onClick={() => setEscolher(item)}>
                  Designar
                </Button>
              )}
            </Linha>
          ))}
      </ul>

      <Dialog open={escolher !== null} onOpenChange={(aberto) => !aberto && setEscolher(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leito {escolher?.leito}</DialogTitle>
            <DialogDescription>Escolha o carrinho que vai limpar este leito.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {(carrinhos.data ?? []).map((c) => (
              <Button
                key={c.id}
                variant={escolher?.demanda_carrinho_id === c.id ? 'default' : 'outline'}
                className="h-11 px-4 text-base"
                disabled={ocupado}
                onClick={() => {
                  const alvo = escolher;
                  setEscolher(null);
                  if (alvo) {
                    void enviar(
                      '/demandas/limpeza',
                      {
                        leitoId: alvo.leito_id,
                        carrinhoId: c.id,
                        colaboradorToken: cracha.qrToken,
                      },
                      `Leito ${alvo.leito} enviado para ${c.nome}`,
                    );
                  }
                }}
              >
                {c.nome}
              </Button>
            ))}
            {carrinhos.data?.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum carrinho cadastrado.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

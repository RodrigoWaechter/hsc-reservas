import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  ORDEM_ESTADOS,
  lerSetorSalvo,
  ordenarLeitos,
  salvarSetor,
  useSituacaoLeitos,
} from '@/componentes/situacao-leitos-comum';
import { CartaoLeito } from '@/paginas/situacao-leitos';
import { apiFetch, ErroApi } from '@/lib/api';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';
import {
  ESTADOS_LEITO,
  ROTULO_PRIORIDADE,
  type Carrinho,
  type SituacaoLeito,
} from '@/lib/tipos';

type Aba = 'VESTIR' | 'LIMPAR' | 'TODOS';

function abaDaUrl(valor: string | null): Aba {
  if (valor === 'limpar') return 'LIMPAR';
  if (valor === 'todos') return 'TODOS';
  return 'VESTIR';
}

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
      {item.prioridade === null && <Badge variant="secondary">Reservado</Badge>}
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
  // Os Alertas abrem esta tela já na aba e no leito certos (?aba=limpar&leito=AL-402A).
  const [parametros] = useSearchParams();
  const [aba, setAba] = useState<Aba>(() => abaDaUrl(parametros.get('aba')));
  const [texto, setTexto] = useState(() => parametros.get('leito') ?? '');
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
  // Mesmo padrão da Situação dos leitos e do quadro: 'todos' (padrão salvo) ou um setor
  // que exista; qualquer outro valor (aparelho novo, setor removido) volta para todos.
  const setorValido = setor === 'todos' || setores.some(([id]) => id === setor) ? setor : 'todos';
  const busca = normalizar(texto);
  const filtrados = leitos.filter(
    (l) =>
      (setorValido === 'todos' || l.setor_id === setorValido) &&
      (!busca || normalizar(l.leito).includes(busca)),
  );
  // Pendentes (sem ninguém) primeiro; os já assumidos/enviados ficam embaixo, com quem está.
  const pendentesPrimeiro = (a: SituacaoLeito, b: SituacaoLeito): number =>
    Number(Boolean(a.demanda_id)) - Number(Boolean(b.demanda_id)) || ordenarLeitos(a, b);
  // A vestir: leitos limpos. A limpar: leitos sujos com reserva definida pelo NIR.
  const paraVestir = filtrados.filter((l) => l.estado === 'LIMPO').sort(pendentesPrimeiro);
  const paraLimpar = filtrados
    .filter((l) => l.estado === 'SUJO' && l.reserva_id !== null)
    .sort(pendentesPrimeiro);
  const lista = aba === 'VESTIR' ? paraVestir : aba === 'LIMPAR' ? paraLimpar : filtrados;
  const grupos = ORDEM_ESTADOS.map(
    (e) => [e, filtrados.filter((l) => l.estado === e).sort(ordenarLeitos)] as const,
  ).filter(([, itens]) => itens.length > 0);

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

      <h1 className="text-xl font-semibold">Demandas</h1>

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
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ['VESTIR', 'A vestir', paraVestir.filter((l) => !l.demanda_id).length],
            ['LIMPAR', 'A limpar', paraLimpar.filter((l) => !l.demanda_id).length],
            ['TODOS', 'Todos os leitos', null],
          ] as const
        ).map(([valor, rotulo, n]) => (
          <Button
            key={valor}
            variant={aba === valor ? 'default' : 'outline'}
            className="h-11 px-2 text-base"
            onClick={() => setAba(valor)}
          >
            {rotulo}
            {n !== null && ` (${n})`}
          </Button>
        ))}
      </div>

      <p className="text-sm text-muted-foreground">
        {aba === 'VESTIR'
          ? 'Leitos limpos esperando camareira — assuma o que você vai vestir.'
          : aba === 'LIMPAR'
            ? 'Leitos sujos com reserva do NIR — envie para um carrinho.'
            : 'Todos os leitos, por estado. Reservados e com prioridade aparecem primeiro.'}
      </p>

      {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando leitos…</p>}
      {!consulta.isLoading && lista.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {busca ? 'Nenhum leito encontrado.' : 'Nada pendente agora.'}
        </p>
      )}

      {aba === 'TODOS' && (
        <div className="flex flex-col gap-5">
          {grupos.map(([e, itens]) => (
            <section key={e}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <span className={cn('size-2.5 rounded-full', COR_ESTADO[e].ponto)} />
                {ESTADOS_LEITO[e]}
                <span className="font-normal text-muted-foreground">({itens.length})</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {itens.map((item) => (
                  <CartaoLeito key={item.leito_id} item={item} agora={agora} semMeta />
                ))}
              </ul>
            </section>
          ))}
        </div>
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

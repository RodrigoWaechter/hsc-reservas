import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock, TriangleAlert, Wrench } from 'lucide-react';
import { ORDEM_ESTADOS, type Estado } from '@/componentes/situacao-leitos-comum';
import {
  ASPECTO,
  alturaCabecalho,
  calcularLayout,
  colunasDoSetor,
  medidas,
} from '@/lib/layout-quadro';
import { cn } from '@/lib/utils';
import { ESTADOS_LEITO, type SituacaoLeito } from '@/lib/tipos';

const FUNDO: Record<Estado, string> = {
  SUJO: 'bg-red-700',
  EM_LIMPEZA: 'bg-amber-600',
  LIMPO: 'bg-sky-600',
  EM_ARRUMACAO: 'bg-purple-900',
  PRONTO: 'bg-green-700',
};

const LISTRAS: CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(45deg, rgba(255,255,255,0.28) 0 6px, transparent 6px 14px)',
};

function rotulo(leito: string): string {
  return leito.replace(/^[A-Za-zÀ-ú]+-/, '');
}

function sigla(leitos: SituacaoLeito[]): string | null {
  const prefixos = new Set(leitos.map((l) => /^([A-Za-zÀ-ú]+)-/.exec(l.leito)?.[1] ?? ''));
  const [unico] = [...prefixos];
  return prefixos.size === 1 && unico ? unico : null;
}

function tempoCurto(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas}h${String(minutos % 60).padStart(2, '0')}`;
  return `${Math.floor(horas / 24)}d${horas % 24}h`;
}

function minutosNaEtapa(item: SituacaoLeito, agora: Date): number | null {
  if (!item.etapa_inicio_em) return null;
  return Math.max(
    0,
    Math.floor((agora.getTime() - new Date(item.etapa_inicio_em).getTime()) / 60000),
  );
}

function Segmento({ estado, n }: { estado: Estado; n: number }): ReactNode {
  const caixa = useRef<HTMLDivElement>(null);
  const medida = useRef<HTMLSpanElement>(null);
  const [cabeTexto, setCabeTexto] = useState(false);

  useLayoutEffect(() => {
    const el = caixa.current;
    const texto = medida.current;
    if (!el || !texto) return;
    const verificar = (): void => setCabeTexto(texto.offsetWidth + 16 <= el.clientWidth);
    verificar();
    const observar = new ResizeObserver(verificar);
    observar.observe(el);
    return () => observar.disconnect();
  }, [n]);

  return (
    <div
      ref={caixa}
      title={`${ESTADOS_LEITO[estado]}: ${n}`}
      className={cn(
        'relative flex min-w-14 items-center justify-center gap-2 overflow-hidden px-2',
        FUNDO[estado],
      )}
      style={{ flexGrow: n, flexBasis: 0 }}
    >
      <span
        ref={medida}
        aria-hidden="true"
        className="invisible absolute flex w-max items-center gap-2 whitespace-nowrap"
      >
        <span className="text-xl">{ESTADOS_LEITO[estado]}</span>
        <span className="text-2xl font-bold">{n}</span>
      </span>
      {cabeTexto && <span className="text-xl whitespace-nowrap">{ESTADOS_LEITO[estado]}</span>}
      <span className="text-2xl font-bold tabular-nums">{n}</span>
    </div>
  );
}

export function BarraEstados({
  leitos,
  className,
}: {
  leitos: SituacaoLeito[];
  className?: string;
}): ReactNode {
  return (
    <div
      className={cn('flex h-14 min-w-0 flex-1 overflow-hidden rounded-xl text-white', className)}
    >
      {ORDEM_ESTADOS.map((estado) => {
        const n = leitos.filter((l) => l.estado === estado).length;
        return n === 0 ? null : <Segmento key={estado} estado={estado} n={n} />;
      })}
    </div>
  );
}

function Quadrado({
  item,
  tamanho,
  agora,
}: {
  item: SituacaoLeito;
  tamanho: number;
  agora: Date;
}): ReactNode {
  const minutos =
    item.estado === 'EM_LIMPEZA' || item.estado === 'EM_ARRUMACAO'
      ? minutosNaEtapa(item, agora)
      : null;
  const passou =
    minutos !== null && item.etapa_meta_minutos !== null && minutos > item.etapa_meta_minutos;
  const texto = rotulo(item.leito);
  const prioridade = item.reserva_id && item.prioridade !== null ? `P${item.prioridade}` : null;
  const fontePrioridade = Math.max(tamanho * 0.13, 9);
  const livre = tamanho * 0.84 - (prioridade ? fontePrioridade * 1.9 + tamanho * 0.04 : 0);
  const fonteNumero = Math.max(Math.min(tamanho * 0.26, livre / (texto.length * 0.62)), 9);
  const naoConformes = item.estado === 'PRONTO' ? item.nao_conformes_pendentes : 0;
  const manutencao = item.estado === 'PRONTO' && item.manutencao_pendente;
  const fonteSinal = Math.max(tamanho * 0.15, 10);
  return (
    <div
      className={cn('relative overflow-hidden rounded-lg text-white', FUNDO[item.estado])}
      style={{ width: tamanho, height: tamanho * ASPECTO, ...(item.isolamento ? LISTRAS : {}) }}
      title={item.leito}
    >
      <span
        className="absolute top-[6%] left-[8%] font-bold leading-none whitespace-nowrap"
        style={{ fontSize: fonteNumero }}
      >
        {texto}
      </span>
      {prioridade && (
        <span
          className="absolute top-0 right-0 rounded-bl-md bg-white px-[0.35em] font-bold leading-snug text-black"
          style={{ fontSize: fontePrioridade }}
        >
          {prioridade}
        </span>
      )}
      {(naoConformes > 0 || manutencao) && (
        <span
          className="absolute bottom-[8%] left-[8%] flex gap-[0.25em]"
          style={{ fontSize: fonteSinal }}
        >
          {naoConformes > 0 && (
            <span
              title={`${naoConformes} item(ns) não conforme(s) no último checklist`}
              className="rounded bg-white p-[0.2em] text-red-700"
            >
              <TriangleAlert style={{ width: '1.1em', height: '1.1em' }} />
            </span>
          )}
          {manutencao && (
            <span
              title="Item marcado para manutenção no último checklist"
              className="rounded bg-white p-[0.2em] text-amber-600"
            >
              <Wrench style={{ width: '1.1em', height: '1.1em' }} />
            </span>
          )}
        </span>
      )}
      {minutos !== null && (
        <span
          className={cn(
            'absolute bottom-[8%] left-[9%] max-w-[86%] overflow-hidden rounded px-[0.25em] leading-snug whitespace-nowrap tabular-nums',
            passou && 'bg-white font-semibold text-red-700',
          )}
          style={{ fontSize: Math.max(tamanho * 0.15, 10) }}
        >
          {tempoCurto(minutos)}
        </span>
      )}
    </div>
  );
}

export function QuadroLeitos({
  leitos,
  agora,
}: {
  leitos: SituacaoLeito[];
  agora: Date;
}): ReactNode {
  const area = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ largura: 0, altura: 0 });
  const [pagina, setPagina] = useState(0);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const observar = new ResizeObserver(([e]) =>
      setMedida({ largura: e.contentRect.width, altura: e.contentRect.height }),
    );
    observar.observe(el);
    return () => observar.disconnect();
  }, []);

  const setores = useMemo(() => {
    const mapa = new Map<string, SituacaoLeito[]>();
    for (const l of leitos) mapa.set(l.setor_id, [...(mapa.get(l.setor_id) ?? []), l]);
    return [...mapa.entries()]
      .map(([id, itens]) => ({
        id,
        nome: itens[0].setor,
        sigla: sigla(itens),
        itens: itens.sort((a, b) => a.leito.localeCompare(b.leito, 'pt-BR', { numeric: true })),
      }))
      .sort((a, b) => b.itens.length - a.itens.length || a.nome.localeCompare(b.nome));
  }, [leitos]);

  const layout = useMemo(
    () =>
      calcularLayout(
        setores.map((s) => ({ id: s.id, leitos: s.itens.length })),
        medida.largura - 4,
        medida.altura - 4,
      ),
    [setores, medida],
  );

  const totalPaginas = layout.paginas.length;
  useEffect(() => setPagina(0), [totalPaginas]);
  const atual = Math.min(pagina, Math.max(totalPaginas - 1, 0));

  function irPara(passo: number): void {
    setPagina((atual + passo + totalPaginas) % totalPaginas);
  }

  const visiveis = new Set(layout.paginas[atual] ?? []);
  const t = layout.tamanho;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div ref={area} className="relative min-h-0 flex-1 overflow-hidden">
        {totalPaginas > 1 && (
          <div className="absolute right-0 bottom-0 z-10 flex items-center gap-1 rounded-lg border bg-card p-1 text-lg font-semibold shadow-sm">
            <button
              type="button"
              aria-label="Página anterior"
              className="rounded-md p-1.5 hover:bg-accent"
              onClick={() => irPara(-1)}
            >
              <ChevronLeft className="size-5" />
            </button>
            <span className="px-1 tabular-nums">
              Página {atual + 1} de {totalPaginas}
            </span>
            <button
              type="button"
              aria-label="Próxima página"
              className="rounded-md p-1.5 hover:bg-accent"
              onClick={() => irPara(1)}
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
        )}
        <div className="flex flex-wrap content-start items-start gap-4">
          {setores
            .filter((s) => visiveis.has(s.id))
            .map((s) => (
              <section
                key={s.id}
                className="rounded-xl border bg-card p-4 shadow-sm"
                style={{ width: medidas(s.itens.length, t).largura }}
              >
                <h2
                  className="flex items-baseline gap-2 overflow-hidden font-semibold whitespace-nowrap"
                  style={{ fontSize: t * 0.15 + 4, height: alturaCabecalho(t) }}
                >
                  {s.sigla && <span>{s.sigla}</span>}
                  <span className="min-w-0 truncate text-muted-foreground">{s.nome}</span>
                </h2>
                <div
                  className="grid gap-2"
                  style={{
                    gridTemplateColumns: `repeat(${colunasDoSetor(s.itens.length)}, ${t}px)`,
                  }}
                >
                  {s.itens.map((item) => (
                    <Quadrado key={item.leito_id} item={item} tamanho={t} agora={agora} />
                  ))}
                </div>
              </section>
            ))}
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 text-base text-muted-foreground 2xl:gap-x-8 2xl:text-lg">
        {ORDEM_ESTADOS.map((estado) => (
          <span key={estado} className="flex items-center gap-2">
            <span className={cn('inline-block size-5 rounded', FUNDO[estado])} />
            {ESTADOS_LEITO[estado]}
          </span>
        ))}
        <span className="flex items-center gap-2">
          <span className="rounded border border-black/30 bg-white px-1 text-sm font-bold text-black">
            P1
          </span>
          reservado, com prioridade
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block size-5 rounded bg-neutral-500" style={LISTRAS} />
          isolamento
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded border border-red-700/40 bg-white p-0.5 text-red-700">
            <Clock className="size-4" />
          </span>
          tempo em vermelho: passou da meta
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded border border-amber-600/40 bg-white p-0.5 text-amber-600">
            <Wrench className="size-4" />
          </span>
          pronto, com item para manutenção
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded border border-red-700/40 bg-white p-0.5 text-red-700">
            <TriangleAlert className="size-4" />
          </span>
          pronto, com item não conforme
        </span>
      </footer>
    </div>
  );
}

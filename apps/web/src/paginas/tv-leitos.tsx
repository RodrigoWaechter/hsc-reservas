import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lerSetorSalvo, salvarSetor, useSituacaoLeitos } from '@/componentes/situacao-leitos-comum';
import { BarraEstados, QuadroLeitos } from '@/componentes/quadro-leitos';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';

export function PaginaTvLeitos(): ReactNode {
  useTick(30000);
  const tela = useRef<HTMLDivElement>(null);
  const [telaCheia, setTelaCheia] = useState(false);
  const agora = new Date();
  const consulta = useSituacaoLeitos();
  const [setor, setSetor] = useState<string>(lerSetorSalvo);

  useEffect(() => {
    const atualizar = (): void => setTelaCheia(document.fullscreenElement === tela.current);
    document.addEventListener('fullscreenchange', atualizar);
    return () => document.removeEventListener('fullscreenchange', atualizar);
  }, []);

  function alternarTelaCheia(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void tela.current?.requestFullscreen();
  }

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
    <div
      ref={tela}
      className={cn(
        'flex flex-col overflow-hidden',
        telaCheia ? 'h-screen bg-muted p-4' : 'h-[calc(100dvh-7.5rem)] min-h-[28rem]',
      )}
    >
      <header className="mb-3 flex flex-wrap items-center gap-4">
        <span className="hidden text-5xl font-semibold tabular-nums sm:inline">
          {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <BarraEstados leitos={doSetor} className="order-last basis-full xl:order-none xl:basis-0" />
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
        <Button variant="outline" size="lg" onClick={alternarTelaCheia}>
          {telaCheia ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
          {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
        </Button>
      </header>

      <QuadroLeitos leitos={doSetor} agora={agora} />
    </div>
  );
}

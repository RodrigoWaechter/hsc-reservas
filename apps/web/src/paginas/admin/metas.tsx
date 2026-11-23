import { useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch, ErroApi } from '@/lib/api';
import { useMetas } from '@/lib/dados';
import { formatarDataHora } from '@/lib/decorrido';
import { formatarMeta } from '@/lib/meta-tempo';
import { TemposEspera } from '@/componentes/tempos-espera';
import { cn } from '@/lib/utils';
import { TIPOS_LIMPEZA, type MetaTempo } from '@/lib/tipos';

function minutosValidos(texto: string): number | null {
  const n = Number(texto);
  return Number.isInteger(n) && n >= 1 && n <= 600 ? n : null;
}

function LinhaMeta({ meta }: { meta: MetaTempo }): ReactNode {
  const client = useQueryClient();
  const [limpeza, setLimpeza] = useState(String(meta.minutos_limpeza ?? ''));
  const [vestir, setVestir] = useState(String(meta.minutos_vestir ?? ''));
  const ml = minutosValidos(limpeza);
  const mv = minutosValidos(vestir);
  const alterado = ml !== meta.minutos_limpeza || mv !== meta.minutos_vestir;

  const salvar = useMutation({
    mutationFn: () =>
      apiFetch(`/metas/${meta.tipo_limpeza}`, {
        method: 'PUT',
        body: JSON.stringify({ minutosLimpeza: ml, minutosVestir: mv }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['metas'] });
      void client.invalidateQueries({ queryKey: ['leitos'] });
      void client.invalidateQueries({ queryKey: ['execucoes'] });
      toast.success(`Meta de ${TIPOS_LIMPEZA[meta.tipo_limpeza].toLowerCase()} salva.`);
    },
    onError: (excecao) =>
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao salvar a meta.'),
  });

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{TIPOS_LIMPEZA[meta.tipo_limpeza]}</p>
        {meta.atualizado_em && (
          <p className="text-xs text-muted-foreground">
            Alterada por {meta.atualizado_por_nome ?? '—'} em {formatarDataHora(meta.atualizado_em)}
          </p>
        )}
      </div>
      <form
        className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (ml === null || mv === null) {
            toast.error('Informe minutos entre 1 e 600.');
            return;
          }
          salvar.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Higienização (min)
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            value={limpeza}
            onChange={(e) => setLimpeza(e.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Vestir (min)
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            value={vestir}
            onChange={(e) => setVestir(e.target.value)}
            required
          />
        </label>
        <p className="col-span-2 text-sm sm:col-span-1 sm:pb-2">
          Meta total{' '}
          <span className="font-mono font-semibold">
            {ml !== null && mv !== null ? formatarMeta(ml + mv) : '—'}
          </span>
        </p>
        <Button
          type="submit"
          className="col-span-2 sm:col-span-1"
          disabled={!alterado || salvar.isPending}
        >
          {salvar.isPending ? 'Salvando...' : 'Salvar'}
        </Button>
      </form>
    </div>
  );
}

export function PaginaMetas(): ReactNode {
  const consulta = useMetas();
  const [aba, setAba] = useState<'metas' | 'esperas'>('metas');
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-3 text-xl font-semibold">Metas de tempo</h1>
      <div className="mb-4 flex gap-1 border-b">
        {(
          [
            ['metas', 'Metas'],
            ['esperas', 'Tempos de espera'],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              aba === valor
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => setAba(valor)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {aba === 'esperas' ? (
        <TemposEspera />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            Tempo esperado para higienizar e para vestir o leito. O cronômetro fica amarelo a partir
            de 80% da meta e vermelho quando passa. A meta total vai para a coluna Meta da planilha
            de tempos.
          </p>
          <Card>
            <CardContent className="flex flex-col gap-3 pt-6">
              {(consulta.data ?? []).map((m) => (
                <LinhaMeta key={`${m.tipo_limpeza}-${m.atualizado_em ?? ''}`} meta={m} />
              ))}
              {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

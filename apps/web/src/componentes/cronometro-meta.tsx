import type { ReactNode } from 'react';
import { Timer } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTick } from '@/lib/tique';
import { formatarCronometro, formatarMeta, situacaoMeta } from '@/lib/meta-tempo';

const COR: Record<string, string> = {
  dentro: 'border-green-600 bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200',
  atencao: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  fora: 'border-red-600 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200',
  semMeta: 'border-border bg-muted text-foreground',
};

const ROTULO: Record<string, string> = {
  dentro: 'dentro da meta',
  atencao: 'perto da meta',
  fora: 'fora da meta',
};

export function CronometroMeta({
  inicio,
  metaMinutos,
  tamanho = 'normal',
  className,
}: {
  inicio: string;
  metaMinutos: number | null;
  tamanho?: 'normal' | 'grande' | 'pequeno';
  className?: string;
}): ReactNode {
  useTick(1000);
  const decorrido = Date.now() - new Date(inicio).getTime();
  const situacao = situacaoMeta(decorrido, metaMinutos);
  const texto = formatarCronometro(decorrido);

  return (
    <span
      role="timer"
      title={
        metaMinutos
          ? `Meta ${formatarMeta(metaMinutos)} (${situacao ? ROTULO[situacao] : ''})`
          : 'Sem meta definida'
      }
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-mono tabular-nums',
        COR[situacao ?? 'semMeta'],
        tamanho === 'grande' && 'px-3 py-1 text-2xl font-bold',
        tamanho === 'normal' && 'px-2 py-0.5 text-sm font-semibold',
        tamanho === 'pequeno' && 'px-1.5 py-0 text-xs font-semibold',
        className,
      )}
    >
      <Timer className={tamanho === 'grande' ? 'size-5' : 'size-3.5'} />
      {texto}
      {metaMinutos ? (
        <span className="font-sans font-normal opacity-75">/ {formatarMeta(metaMinutos)}</span>
      ) : null}
    </span>
  );
}

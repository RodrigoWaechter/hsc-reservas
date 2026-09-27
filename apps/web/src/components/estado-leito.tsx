import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { ESTADOS_LEITO } from '@/lib/tipos';

// Cores para leitura rápida pelo NIR: Sujo em vermelho, Limpo em amarelo
// (ainda falta vestir), Pronto em verde; etapas em andamento em azul/violeta.
const CLASSES_ESTADO: Record<string, string> = {
  SUJO: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  EM_LIMPEZA: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  LIMPO: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  EM_ARRUMACAO: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  PRONTO: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

export function BadgeEstadoLeito({
  estado,
  className,
}: {
  estado: string;
  className?: string;
}): ReactNode {
  if (!estado) return null;
  return (
    <Badge variant="secondary" className={cn(CLASSES_ESTADO[estado], className)}>
      {ESTADOS_LEITO[estado] ?? estado}
    </Badge>
  );
}

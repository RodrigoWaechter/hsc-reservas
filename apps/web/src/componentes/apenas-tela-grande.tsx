import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MonitorOff } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

// Mesmo limite do breakpoint `lg` do Tailwind: celular (inclusive deitado) fica de fora;
// tablet deitado, monitor e TV passam.
export const CONSULTA_TELA_GRANDE = '(min-width: 1024px)';

function telaGrandeAgora(): boolean {
  return typeof window === 'undefined' || window.matchMedia(CONSULTA_TELA_GRANDE).matches;
}

export function useTelaGrande(): boolean {
  const [grande, setGrande] = useState(telaGrandeAgora);
  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_TELA_GRANDE);
    const atualizar = (): void => setGrande(consulta.matches);
    atualizar();
    consulta.addEventListener('change', atualizar);
    return () => consulta.removeEventListener('change', atualizar);
  }, []);
  return grande;
}

/** Modo TV: só abre em monitor ou TV; em dispositivo móvel mostra um aviso no lugar. */
export function ApenasTelaGrande({ children }: { children: ReactNode }): ReactNode {
  const grande = useTelaGrande();
  if (grande) return children;
  return (
    <div className="flex min-h-[60dvh] items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center">
        <MonitorOff className="size-10 text-muted-foreground" />
        <h1 className="text-lg font-semibold">Modo TV indisponível no celular</h1>
        <p className="text-sm text-muted-foreground">
          Esta tela foi feita para monitor ou TV. Abra em um computador ou na TV do setor.
        </p>
        <Link to="/" className={buttonVariants()}>
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}

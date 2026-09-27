import { WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useOnline } from '@/lib/online';

export function FaixaOffline(): ReactNode {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-sm font-medium text-amber-950"
    >
      <WifiOff className="size-4" />
      Sem conexão com o servidor — dados não são lidos ou alterados offline.
    </div>
  );
}

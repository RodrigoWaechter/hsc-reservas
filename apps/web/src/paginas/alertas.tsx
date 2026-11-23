import { useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BedDouble, BellRing, Sparkles, Truck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useCrachaSessao } from '@/componentes/identificar-cracha';
import { textoAlerta, useAlertas, type Alerta } from '@/lib/alertas-demanda';
import { apiFetch, ErroApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';
import { ROTULO_PRIORIDADE } from '@/lib/tipos';

const ESTILO: Record<Alerta['tipo'], { borda: string; icone: typeof BedDouble }> = {
  VESTIR: { borda: 'border-l-sky-500', icone: BedDouble },
  ENVIAR_CARRINHO: { borda: 'border-l-red-500', icone: Truck },
  HIGIENIZAR: { borda: 'border-l-red-500', icone: Sparkles },
};

function CartaoAlerta({
  alerta,
  agora,
  children,
}: {
  alerta: Alerta;
  agora: Date;
  children: ReactNode;
}): ReactNode {
  const { icone: Icone, borda } = ESTILO[alerta.tipo];
  return (
    <li className={cn('rounded-md border border-l-4 bg-card p-3', borda)}>
      <div className="flex flex-wrap items-center gap-3">
        <Icone className="size-6 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-tight font-semibold">{textoAlerta(alerta)}</p>
          <p className="text-sm text-muted-foreground">
            {alerta.setor}
            {alerta.desde ? ` · esperando há ${formatarDecorrido(alerta.desde, agora)}` : ''}
            {alerta.enviadoPor ? ` · enviado por ${alerta.enviadoPor}` : ''}
          </p>
          {(alerta.prioridade !== null || alerta.isolamento || alerta.observacao) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {alerta.prioridade !== null && (
                <Badge variant="outline">
                  {ROTULO_PRIORIDADE[alerta.prioridade] ?? `P${alerta.prioridade}`}
                </Badge>
              )}
              {alerta.isolamento && (
                <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                  Isolamento: {alerta.isolamento}
                </Badge>
              )}
              {alerta.observacao && (
                <span className="text-xs text-muted-foreground">{alerta.observacao}</span>
              )}
            </div>
          )}
        </div>
        <div className="ml-auto flex flex-wrap justify-end gap-2">{children}</div>
      </div>
    </li>
  );
}

export function PaginaAlertas(): ReactNode {
  useTick(30000);
  const agora = new Date();
  const navegar = useNavigate();
  const client = useQueryClient();
  const { usuario } = useAuth();
  const { alertas, carregando } = useAlertas();
  // Mesmo crachá da tela de Demandas/Vestir: se a camareira já se identificou, assume direto.
  const [cracha] = useCrachaSessao('hsc.vestir.cracha');
  const [ocupado, setOcupado] = useState(false);
  const ehCarrinho = usuario?.perfil === 'HIGIENIZACAO';

  async function assumir(alerta: Alerta): Promise<void> {
    if (!cracha) {
      navegar(`/demandas?aba=vestir&leito=${encodeURIComponent(alerta.leito)}`);
      return;
    }
    setOcupado(true);
    try {
      await apiFetch('/demandas/vestir', {
        method: 'POST',
        body: JSON.stringify({ leitoId: alerta.leitoId, colaboradorToken: cracha.qrToken }),
      });
      toast.success(`Leito ${alerta.leito} é seu — vá até ele e leia o QR em Vestir leito.`);
      void client.invalidateQueries({ queryKey: ['leitos'] });
    } catch (excecao) {
      toast.error(
        excecao instanceof ErroApi ? excecao.mensagem : 'Falha de comunicação. Tente de novo.',
      );
    } finally {
      setOcupado(false);
    }
  }

  const lista = alertas ?? [];

  return (
    <div className="ampliar-toque mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <BellRing className="size-5" />
          Alertas
          {lista.length > 0 && (
            <span className="rounded-full bg-red-600 px-2 text-sm font-semibold text-white">
              {lista.length}
            </span>
          )}
        </h1>
        <p className="text-sm text-muted-foreground">
          {ehCarrinho
            ? 'Leitos enviados pelas camareiras para este carrinho. O alerta sai quando a limpeza começa.'
            : 'Leitos esperando por uma camareira. O alerta sai quando alguém assume o leito ou o envia para um carrinho.'}
        </p>
      </div>

      {carregando && <p className="text-sm text-muted-foreground">Carregando alertas…</p>}

      {!carregando && lista.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Nenhum alerta em aberto.
          </CardContent>
        </Card>
      )}

      <ul className="flex flex-col gap-2">
        {lista.map((alerta) => (
          <CartaoAlerta key={alerta.chave} alerta={alerta} agora={agora}>
            {alerta.tipo === 'VESTIR' && (
              <Button className="h-11 px-5" disabled={ocupado} onClick={() => void assumir(alerta)}>
                Assumir
              </Button>
            )}
            {alerta.tipo === 'ENVIAR_CARRINHO' && (
              <Button
                className="h-11 px-5"
                onClick={() =>
                  navegar(`/demandas?aba=limpar&leito=${encodeURIComponent(alerta.leito)}`)
                }
              >
                Enviar a um carrinho
              </Button>
            )}
            {alerta.tipo === 'HIGIENIZAR' && (
              <Button className="h-11 px-5" onClick={() => navegar('/carrinho')}>
                Ir para a leitura
              </Button>
            )}
          </CartaoAlerta>
        ))}
      </ul>
    </div>
  );
}

import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Camera, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LeitorQr } from '@/componentes/leitor-qr';
import { useColaboradoras } from '@/lib/dados';
import { tocarErro, tocarSucesso } from '@/lib/som';
import type { FuncaoColaboradora } from '@/lib/tipos';

export interface Cracha {
  id: string;
  nome: string;
  qrToken: string;
}

function ler(chave: string): Cracha | null {
  try {
    const bruto = sessionStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as Cracha) : null;
  } catch {
    return null;
  }
}

function guardar(chave: string, cracha: Cracha | null): void {
  try {
    if (cracha) sessionStorage.setItem(chave, JSON.stringify(cracha));
    else sessionStorage.removeItem(chave);
  } catch {}
}

export function useCrachaSessao(chave: string): [Cracha | null, (cracha: Cracha | null) => void] {
  const [cracha, setCracha] = useState<Cracha | null>(() => ler(chave));
  const definir = useCallback(
    (novo: Cracha | null) => {
      setCracha(novo);
      guardar(chave, novo);
    },
    [chave],
  );
  return [cracha, definir];
}

export function IdentificarCracha({
  funcao,
  aoIdentificar,
}: {
  funcao: FuncaoColaboradora;
  aoIdentificar: (cracha: Cracha) => void;
}): ReactNode {
  const consulta = useColaboradoras();
  const [erro, setErro] = useState<string | null>(null);
  const ativas = (consulta.data ?? []).filter((c) => c.ativo && c.funcao === funcao);
  const rotulo = funcao === 'CAMAREIRA' ? 'da camareira' : 'da higienizadora';

  function aoLer(texto: string): void {
    const encontrada = ativas.find((c) => c.qrToken === texto);
    if (!encontrada) {
      tocarErro();
      setErro(`Crachá não reconhecido. Leia o QR pessoal ${rotulo}.`);
      return;
    }
    tocarSucesso();
    setErro(null);
    aoIdentificar({ id: encontrada.id, nome: encontrada.nome, qrToken: encontrada.qrToken });
  }

  return (
    <div className="ampliar-toque mx-auto flex w-full max-w-md flex-col gap-4 md:max-w-xl">
      <div className="rounded-xl border bg-card p-4 text-center">
        <p className="text-lg font-semibold">Leia seu crachá</p>
        <p className="text-sm text-muted-foreground">QR pessoal {rotulo}.</p>
      </div>
      <LeitorQr ativo onResult={aoLer} legenda="Aponte para o crachá" />
      {erro && (
        <p className="rounded-md border border-red-600 bg-red-50 p-2 text-center text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
          {erro}
        </p>
      )}
      {ativas.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <Camera className="size-4" />
            Sem câmera? Toque no seu nome:
          </p>
          <div className="flex flex-wrap gap-2">
            {ativas.map((c) => (
              <Button
                key={c.id}
                variant="outline"
                className="h-11 px-4 text-base"
                onClick={() => aoLer(c.qrToken)}
              >
                {c.nome}
              </Button>
            ))}
          </div>
        </div>
      )}
      {consulta.isSuccess && ativas.length === 0 && (
        <p className="text-center text-sm text-muted-foreground">
          Nenhum crachá {funcao === 'CAMAREIRA' ? 'de camareira' : 'de higienização'} cadastrado.
          Peça à gestão da higienização para cadastrar em Colaboradoras.
        </p>
      )}
    </div>
  );
}

export function FaixaCracha({
  cracha,
  legenda,
  aoTrocar,
  children,
}: {
  cracha: Cracha;
  legenda: string;
  aoTrocar: () => void;
  children?: ReactNode;
}): ReactNode {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border bg-card p-3">
      <div className="min-w-0">
        <p className="truncate font-semibold leading-tight">{cracha.nome}</p>
        <p className="text-xs text-muted-foreground">{legenda}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        {children}
        <Button variant="ghost" size="sm" title="Trocar de crachá / encerrar" onClick={aoTrocar}>
          <LogOut className="size-4" />
          Trocar
        </Button>
      </div>
    </div>
  );
}

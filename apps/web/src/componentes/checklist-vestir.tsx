import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import { Check, CheckCheck, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch, ErroApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { SeletorFotos } from '@/componentes/fotos-ticket';
import type { ChecklistVestir, RespostaChecklist } from '@/lib/tipos';

const TITULO_FORMULARIO: Record<ChecklistVestir['modelo'], string> = {
  LEITO: 'Checklist dos Leitos',
  TERMINAL: 'Check-list Limpeza Terminal',
};

export interface ChecklistPreenchido {
  respostas: { ordem: number; conforme: boolean; manutencao: boolean; observacao: string | null }[];
  observacao: string | null;
}

export function DialogoChecklistVestir({
  leitoToken,
  leito,
  enviando,
  aoFechar,
  aoConfirmar,
}: {
  leitoToken: string;
  leito: string;
  enviando: boolean;
  aoFechar: () => void;
  aoConfirmar: (checklist: ChecklistPreenchido, fotosManutencao: Record<number, string[]>) => void;
}): ReactNode {
  const [modelo, setModelo] = useState<ChecklistVestir | null>(null);
  const [respostas, setRespostas] = useState<Record<number, RespostaChecklist>>({});
  const [observacao, setObservacao] = useState('');
  const [fotos, setFotos] = useState<Record<number, string[]>>({});

  useEffect(() => {
    let ativo = true;
    apiFetch<ChecklistVestir>(
      `/execucoes/vestir/checklist?leitoRef=${encodeURIComponent(leitoToken)}`,
    )
      .then((ck) => {
        if (!ativo) return;
        setModelo(ck);
        setRespostas(
          Object.fromEntries(
            ck.itens.map((i) => [
              i.ordem,
              { ordem: i.ordem, conforme: null, manutencao: false, observacao: '' },
            ]),
          ),
        );
      })
      .catch((e: unknown) => {
        toast.error(e instanceof ErroApi ? e.mensagem : 'Falha ao carregar o checklist.');
        aoFechar();
      });
    return () => {
      ativo = false;
    };
  }, [leitoToken, aoFechar]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, ChecklistVestir['itens']>();
    for (const item of modelo?.itens ?? []) {
      mapa.set(item.grupo, [...(mapa.get(item.grupo) ?? []), item]);
    }
    return [...mapa.entries()];
  }, [modelo]);

  const total = modelo?.itens.length ?? 0;
  const respondidos = Object.values(respostas).filter((r) => r.conforme !== null).length;
  const completo = total > 0 && respondidos === total;

  function alterar(ordem: number, parcial: Partial<RespostaChecklist>): void {
    setRespostas((atual) => ({ ...atual, [ordem]: { ...atual[ordem], ...parcial } }));
  }

  function marcarTodosConforme(): void {
    setRespostas((atual) =>
      Object.fromEntries(
        Object.values(atual).map((r) => [r.ordem, { ...r, conforme: r.conforme ?? true }]),
      ),
    );
  }

  function enviar(e: FormEvent): void {
    e.preventDefault();
    if (!completo) {
      toast.error(`Responda todos os ${total} itens do checklist.`);
      return;
    }
    aoConfirmar({
      respostas: Object.values(respostas).map((r) => ({
        ordem: r.ordem,
        conforme: r.conforme === true,
        manutencao: r.manutencao,
        observacao: r.conforme === false || r.manutencao ? r.observacao.trim() || null : null,
      })),
      observacao: observacao.trim() || null,
    },
    Object.fromEntries(
      Object.entries(fotos).filter(([ordem]) => respostas[Number(ordem)]?.manutencao),
    ));
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Checklist do leito {leito}</DialogTitle>
          <DialogDescription>
            {modelo
              ? `${TITULO_FORMULARIO[modelo.modelo]} · ${modelo.codigo_documento}`
              : 'Carregando…'}
          </DialogDescription>
        </DialogHeader>

        {modelo && (
          <form onSubmit={enviar} className="flex min-h-0 flex-1 flex-col gap-3">
            <Button type="button" variant="outline" className="h-10" onClick={marcarTodosConforme}>
              <CheckCheck className="size-4" />
              Marcar os demais como conforme
            </Button>

            <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
              {grupos.map(([grupo, itens]) => (
                <div key={grupo} className="mb-3">
                  {grupos.length > 1 && (
                    <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {grupo}
                    </p>
                  )}
                  <ul className="flex flex-col gap-2">
                    {itens.map((item) => {
                      const r = respostas[item.ordem];
                      const pedeObs = r?.conforme === false || r?.manutencao;
                      return (
                        <li
                          key={item.ordem}
                          className={cn(
                            'rounded-md border p-2',
                            r?.conforme === false && 'border-destructive/50 bg-destructive/5',
                          )}
                        >
                          <p className="mb-2 text-sm font-medium">{item.descricao}</p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              className="h-10 flex-1"
                              variant={r?.conforme === true ? 'default' : 'outline'}
                              aria-pressed={r?.conforme === true}
                              onClick={() => alterar(item.ordem, { conforme: true })}
                            >
                              <Check className="size-4" />
                              Conforme
                            </Button>
                            <Button
                              type="button"
                              className="h-10 flex-1"
                              variant={r?.conforme === false ? 'destructive' : 'outline'}
                              aria-pressed={r?.conforme === false}
                              onClick={() => alterar(item.ordem, { conforme: false })}
                            >
                              <X className="size-4" />
                              Não
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className={cn(
                                'h-10',
                                r?.manutencao &&
                                  'border-amber-400 bg-amber-100 text-amber-900 hover:bg-amber-200',
                              )}
                              aria-pressed={r?.manutencao}
                              aria-label="Precisa de manutenção"
                              title="Precisa de manutenção"
                              onClick={() => alterar(item.ordem, { manutencao: !r?.manutencao })}
                            >
                              <Wrench className="size-4" />
                              <span className="hidden sm:inline">Manutenção</span>
                            </Button>
                          </div>
                          {r?.manutencao && (
                            <p className="mt-2 text-xs font-medium text-amber-800">
                              Marcado para manutenção — vai abrir um ticket. Tire uma foto:
                            </p>
                          )}
                          {r?.manutencao && (
                            <div className="mt-2">
                              <SeletorFotos
                                fotos={fotos[item.ordem] ?? []}
                                aoMudar={(lista) =>
                                  setFotos((atual) => ({ ...atual, [item.ordem]: lista }))
                                }
                                rotulo="Foto"
                              />
                            </div>
                          )}
                          {pedeObs && (
                            <Input
                              className="mt-2"
                              placeholder={
                                r?.manutencao ? 'O que precisa de manutenção?' : 'Observação'
                              }
                              value={r?.observacao ?? ''}
                              maxLength={500}
                              onChange={(e) => alterar(item.ordem, { observacao: e.target.value })}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              <div className="flex flex-col gap-2 pb-2">
                <Label htmlFor="checklist-obs">Observação geral (opcional)</Label>
                <textarea
                  id="checklist-obs"
                  className="flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  value={observacao}
                  maxLength={1000}
                  onChange={(e) => setObservacao(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter className="items-center">
              <span className="text-xs text-muted-foreground sm:mr-auto">
                {respondidos} de {total} itens respondidos
              </span>
              <Button type="button" variant="outline" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="submit" className="h-10" disabled={!completo || enviando}>
                Entregar leito
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

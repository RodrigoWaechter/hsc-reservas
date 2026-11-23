import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch, ErroApi } from '@/lib/api';
import {
  useColaboradoresManutencao,
  useOficinas,
  type ColaboradorManutencao,
  type Oficina,
} from '@/lib/tickets';

function FormularioColaborador({
  colaborador,
  oficinas,
  aoFechar,
}: {
  colaborador: ColaboradorManutencao | null;
  oficinas: Oficina[];
  aoFechar: () => void;
}): ReactNode {
  const client = useQueryClient();
  const [nome, setNome] = useState(colaborador?.nome ?? '');
  const [ativo, setAtivo] = useState(colaborador?.ativo ?? true);
  const [escolhidas, setEscolhidas] = useState<string[]>(colaborador?.oficinas ?? []);

  const salvar = useMutation({
    mutationFn: () => {
      const corpo = JSON.stringify({ nome: nome.trim(), ativo, oficinas: escolhidas });
      return colaborador
        ? apiFetch(`/colaboradores-manutencao/${colaborador.id}`, { method: 'PATCH', body: corpo })
        : apiFetch('/colaboradores-manutencao', { method: 'POST', body: corpo });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['colaboradores-manutencao'] });
      void client.invalidateQueries({ queryKey: ['oficinas'] });
      toast.success(colaborador ? 'Colaborador atualizado.' : 'Colaborador criado.');
      aoFechar();
    },
    onError: (e) => toast.error(e instanceof ErroApi ? e.mensagem : 'Falha ao salvar.'),
  });

  function enviar(e: FormEvent): void {
    e.preventDefault();
    salvar.mutate();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{colaborador ? 'Editar colaborador' : 'Novo colaborador'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="cm-nome">Nome</Label>
            <Input id="cm-nome" required value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Oficinas onde atua</Label>
            <div className="grid grid-cols-2 gap-2">
              {oficinas.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={escolhidas.includes(o.id)}
                    onChange={(e) =>
                      setEscolhidas((atual) =>
                        e.target.checked ? [...atual, o.id] : atual.filter((id) => id !== o.id),
                      )
                    }
                  />
                  {o.nome}
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
            />
            Ativo
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaginaColaboradoresManutencao(): ReactNode {
  const colaboradores = useColaboradoresManutencao();
  const oficinas = useOficinas();
  const [editando, setEditando] = useState<ColaboradorManutencao | 'novo' | null>(null);
  const listaOficinas = oficinas.data ?? [];
  const nomeOficina = (id: string): string => listaOficinas.find((o) => o.id === id)?.nome ?? '?';

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Oficinas e colaboradores</h1>
          <p className="text-sm text-muted-foreground">
            Quem trabalha em cada oficina. Ao iniciar um reparo, a oficina escolhe o responsável
            entre os colaboradores dela.
          </p>
        </div>
        <Button onClick={() => setEditando('novo')}>
          <Plus className="size-4" />
          Novo colaborador
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {listaOficinas.map((o) => (
          <Card key={o.id}>
            <CardContent className="flex flex-col gap-2 pt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{o.nome}</p>
                {o.terceirizada && <Badge variant="outline">Serviço terceiro</Badge>}
              </div>
              {o.orientacao && <p className="text-xs text-amber-800">{o.orientacao}</p>}
              <div className="flex flex-wrap gap-1.5">
                {o.colaboradores.map((c) => {
                  const completo = colaboradores.data?.find((x) => x.id === c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className="rounded-full border px-2.5 py-1 text-sm hover:bg-accent disabled:opacity-60"
                      disabled={!completo}
                      onClick={() => completo && setEditando(completo)}
                    >
                      {c.nome}
                      {!c.ativo && ' (inativo)'}
                    </button>
                  );
                })}
                {o.colaboradores.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {o.terceirizada ? 'Atendida pela gestão.' : 'Ninguém alocado.'}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {(colaboradores.data ?? []).some((c) => c.oficinas.length === 0) && (
        <Card>
          <CardContent className="flex flex-col gap-2 pt-4">
            <p className="font-semibold">Sem oficina</p>
            <div className="flex flex-wrap gap-1.5">
              {(colaboradores.data ?? [])
                .filter((c) => c.oficinas.length === 0)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="rounded-full border px-2.5 py-1 text-sm hover:bg-accent"
                    onClick={() => setEditando(c)}
                  >
                    {c.nome}
                    {!c.ativo && ' (inativo)'}
                  </button>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        Toque no nome para editar ou mudar de oficina.{' '}
        {colaboradores.data &&
          `${colaboradores.data.filter((c) => c.ativo).length} colaboradores ativos em ${
            new Set(colaboradores.data.flatMap((c) => c.oficinas.map(nomeOficina))).size
          } oficinas.`}
      </p>

      {editando !== null && (
        <FormularioColaborador
          colaborador={editando === 'novo' ? null : editando}
          oficinas={listaOficinas.filter((o) => o.ativo)}
          aoFechar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

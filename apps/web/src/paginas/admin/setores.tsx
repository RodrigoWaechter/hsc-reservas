import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ErroApi } from '@/lib/api';
import { useSetores, type Setor } from '@/lib/dados';

function FormularioSetor({
  aberto,
  aoFechar,
  setor,
}: {
  aberto: boolean;
  aoFechar: (salvo: boolean) => void;
  setor: Setor | null;
}): ReactNode {
  const client = useQueryClient();
  const [nome, setNome] = useState(setor?.nome ?? '');
  const [ramal, setRamal] = useState(setor?.ramal ?? '');
  const [solicitante, setSolicitante] = useState(setor?.solicitante ?? false);
  const [ativo, setAtivo] = useState(setor?.ativo ?? true);

  const salvar = useMutation({
    mutationFn: async () => {
      const corpo = {
        nome: nome.trim(),
        ramal: ramal.trim() === '' ? null : ramal.trim(),
        solicitante,
        ativo,
      };
      if (setor) {
        return apiFetch(`/setores/${setor.id}`, { method: 'PATCH', body: JSON.stringify(corpo) });
      }
      return apiFetch('/setores', { method: 'POST', body: JSON.stringify(corpo) });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['setores'] });
      toast.success(setor ? 'Setor atualizado.' : 'Setor criado.');
      aoFechar(true);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao salvar o setor.');
    },
  });

  async function enviar(evento: FormEvent): Promise<void> {
    evento.preventDefault();
    await salvar.mutateAsync();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{setor ? 'Editar setor' : 'Novo setor'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="setor-nome">Nome</Label>
            <Input
              id="setor-nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Clínica Médica"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="setor-ramal">Ramal (opcional)</Label>
            <Input id="setor-ramal" value={ramal} onChange={(e) => setRamal(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={solicitante}
              onChange={(e) => setSolicitante(e.target.checked)}
              className="size-4"
            />
            Pode pedir reserva (solicitante)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="size-4"
            />
            Ativo
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaginaSetores(): ReactNode {
  const consulta = useSetores();
  const [editando, setEditando] = useState<Setor | null | 'novo'>(null);

  const setores = consulta.data ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Setores</h1>
          <p className="text-sm text-muted-foreground">Cadastre os setores que pedem reservas (RF07).</p>
        </div>
        <Button onClick={() => setEditando('novo')}>
          <Plus className="size-4" />
          Novo setor
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lista de setores</CardTitle>
          <CardDescription>{setores.length} setor(es) cadastrado(s)</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden sm:table-cell">Ramal</TableHead>
                <TableHead>Solicitante</TableHead>
                <TableHead>Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {setores.map((s) => (
                <TableRow
                  key={s.id}
                  className="cursor-pointer"
                  onClick={() => setEditando(s)}
                >
                  <TableCell className="font-medium">{s.nome}</TableCell>
                  <TableCell className="hidden sm:table-cell">{s.ramal ?? '—'}</TableCell>
                  <TableCell>{s.solicitante ? 'Sim' : 'Não'}</TableCell>
                  <TableCell>
                    <Badge variant={s.ativo ? 'secondary' : 'outline'}>
                      {s.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {setores.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground">
                    Nenhum setor cadastrado ainda.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editando !== null && (
        <FormularioSetor
          aberto
          aoFechar={() => setEditando(null)}
          setor={editando === 'novo' ? null : editando}
        />
      )}
    </div>
  );
}

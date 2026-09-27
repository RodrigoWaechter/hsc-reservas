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
import { useConvenios, useTiposLeito, type Convenio, type TipoLeito } from '@/lib/dados';

type Generico = TipoLeito | Convenio;

function FormularioDescricao({
  aberto,
  aoFechar,
  rotulo,
  caminho,
  item,
  chaveQuery,
}: {
  aberto: boolean;
  aoFechar: () => void;
  rotulo: string;
  caminho: string;
  item: Generico | null;
  chaveQuery: string;
}): ReactNode {
  const client = useQueryClient();
  const [descricao, setDescricao] = useState(item?.descricao ?? '');
  const [ativo, setAtivo] = useState(item?.ativo ?? true);

  const salvar = useMutation({
    mutationFn: async () => {
      const corpo = { descricao: descricao.trim(), ativo };
      if (item) {
        return apiFetch(`/${caminho}/${item.id}`, { method: 'PATCH', body: JSON.stringify(corpo) });
      }
      return apiFetch(`/${caminho}`, { method: 'POST', body: JSON.stringify(corpo) });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [chaveQuery] });
      toast.success(item ? 'Registro atualizado.' : 'Registro criado.');
      aoFechar();
    },
    onError: (excecao) => {
      toast.error(
        excecao instanceof ErroApi
          ? excecao.codigo === 'REGISTRO_DUPLICADO' || excecao.codigo.endsWith('_DUPLICADO')
            ? 'Já existe um registro com esta descrição.'
            : excecao.mensagem
          : 'Falha ao salvar.',
      );
    },
  });

  async function enviar(evento: FormEvent): Promise<void> {
    evento.preventDefault();
    await salvar.mutateAsync();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{item ? 'Editar' : 'Novo'} — {rotulo}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`desc-${caminho}`}>Descrição</Label>
            <Input
              id={`desc-${caminho}`}
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>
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
            <Button type="button" variant="outline" onClick={aoFechar}>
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

function SecaoLista({
  titulo,
  descricao,
  caminho,
  chaveQuery,
  itens,
  aoEditar,
  aoNovo,
  novoRotulo,
}: {
  titulo: string;
  descricao: string;
  caminho: string;
  chaveQuery: string;
  itens: Generico[];
  aoEditar: (item: Generico) => void;
  aoNovo: () => void;
  novoRotulo: string;
}): ReactNode {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="text-base">{titulo}</CardTitle>
          <CardDescription>{descricao}</CardDescription>
        </div>
        <Button size="sm" onClick={aoNovo}>
          <Plus className="size-4" />
          {novoRotulo}
        </Button>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Descrição</TableHead>
              <TableHead className="w-24">Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {itens.map((item) => (
              <TableRow key={item.id} className="cursor-pointer" onClick={() => aoEditar(item)}>
                <TableCell className="font-medium">{item.descricao}</TableCell>
                <TableCell>
                  <Badge variant={item.ativo ? 'secondary' : 'outline'}>
                    {item.ativo ? 'Ativo' : 'Inativo'}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {itens.length === 0 && (
              <TableRow>
                <TableCell colSpan={2} className="text-center text-muted-foreground">
                  Nenhum registro.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <p className="sr-only">{caminho}</p>
        <p className="sr-only">{chaveQuery}</p>
      </CardContent>
    </Card>
  );
}

export function PaginaListas(): ReactNode {
  const tipos = useTiposLeito();
  const convenios = useConvenios();
  const [editando, setEditando] = useState<
    { caminho: 'tipos-leito' | 'convenios'; item: Generico | null } | null
  >(null);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Listas de apoio</h1>
        <p className="text-sm text-muted-foreground">
          Tipos de leito e convênios usados nos pedidos de reserva.
        </p>
      </div>

      <SecaoLista
        titulo="Tipos de leito"
        descricao="Enfermaria, apartamento, UTI e afins"
        caminho="tipos-leito"
        chaveQuery="tipos-leito"
        itens={tipos.data ?? []}
        aoEditar={(item) => setEditando({ caminho: 'tipos-leito', item })}
        aoNovo={() => setEditando({ caminho: 'tipos-leito', item: null })}
        novoRotulo="Novo tipo"
      />
      <SecaoLista
        titulo="Convênios"
        descricao="Acomodação: SUS, convênios e particular"
        caminho="convenios"
        chaveQuery="convenios"
        itens={convenios.data ?? []}
        aoEditar={(item) => setEditando({ caminho: 'convenios', item })}
        aoNovo={() => setEditando({ caminho: 'convenios', item: null })}
        novoRotulo="Novo convênio"
      />

      {editando && (
        <FormularioDescricao
          aberto
          aoFechar={() => setEditando(null)}
          rotulo={editando.caminho === 'tipos-leito' ? 'Tipo de leito' : 'Convênio'}
          caminho={editando.caminho}
          chaveQuery={editando.caminho}
          item={editando.item}
        />
      )}
    </div>
  );
}

import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, IdCard, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ErroApi } from '@/lib/api';
import { useColaboradoras, type Colaboradora } from '@/lib/dados';
import { baixarPdf, gerarPdfCrachas } from '@/lib/etiquetas';
import { FUNCOES_COLABORADORA, type FuncaoColaboradora } from '@/lib/tipos';

function FormularioColaboradora({
  aberto,
  aoFechar,
  colaboradora,
}: {
  aberto: boolean;
  aoFechar: (resultado?: { qrToken?: string }) => void;
  colaboradora: Colaboradora | null;
}): ReactNode {
  const client = useQueryClient();
  const [nome, setNome] = useState(colaboradora?.nome ?? '');
  const [matricula, setMatricula] = useState(colaboradora?.matricula ?? '');
  const [ativo, setAtivo] = useState(colaboradora?.ativo ?? true);
  const [funcao, setFuncao] = useState<FuncaoColaboradora>(colaboradora?.funcao ?? 'HIGIENIZACAO');
  const [regenerar, setRegenerar] = useState(false);

  const salvar = useMutation({
    mutationFn: async () => {
      const corpo = {
        nome: nome.trim(),
        matricula: matricula.trim() === '' ? null : matricula.trim(),
        funcao,
        ativo,
        regenerarQr: regenerar,
      };
      if (colaboradora) {
        return apiFetch<{ qrToken?: string }>(`/colaboradoras/${colaboradora.id}`, {
          method: 'PATCH',
          body: JSON.stringify(corpo),
        });
      }
      return apiFetch<{ qrToken?: string }>('/colaboradoras', {
        method: 'POST',
        body: JSON.stringify(corpo),
      });
    },
    onSuccess: (resultado) => {
      void client.invalidateQueries({ queryKey: ['colaboradoras'] });
      toast.success(colaboradora ? 'Colaboradora atualizada.' : 'Colaboradora criada.');
      aoFechar(resultado);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao salvar.');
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
          <DialogTitle>{colaboradora ? 'Editar colaboradora' : 'Nova colaboradora'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="col-nome">Nome</Label>
            <Input id="col-nome" required value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="col-matricula">Matrícula (opcional)</Label>
            <Input id="col-matricula" value={matricula} onChange={(e) => setMatricula(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="col-funcao">Função</Label>
            <select
              id="col-funcao"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={funcao}
              onChange={(e) => setFuncao(e.target.value as FuncaoColaboradora)}
            >
              {(Object.keys(FUNCOES_COLABORADORA) as FuncaoColaboradora[]).map((f) => (
                <option key={f} value={f}>
                  {FUNCOES_COLABORADORA[f]}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Higienização usa o crachá no carrinho; camareira, no vestir.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="size-4"
            />
            Ativa
          </label>
          {colaboradora && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={regenerar}
                onChange={(e) => setRegenerar(e.target.checked)}
                className="size-4"
              />
              Regenerar QR pessoal (invalida o crachá atual)
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => aoFechar()}>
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

export function PaginaColaboradoras(): ReactNode {
  const consulta = useColaboradoras();
  const [editando, setEditando] = useState<Colaboradora | null | 'novo'>(null);

  const [filtro, setFiltro] = useState<FuncaoColaboradora | 'TODAS'>('TODAS');
  const colaboradoras = (consulta.data ?? []).filter(
    (c) => filtro === 'TODAS' || c.funcao === filtro,
  );

  async function imprimirCracha(colaboradora: Colaboradora): Promise<void> {
    try {
      const pdf = await gerarPdfCrachas([colaboradora]);
      baixarPdf(pdf, `cracha-${colaboradora.nome.toLowerCase().replace(/\s+/g, '-')}.pdf`);
      toast.success('Crachá gerado.');
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao gerar o crachá.');
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Colaboradoras</h1>
          <p className="text-sm text-muted-foreground">
            Higienizadoras e camareiras. Cada uma tem um crachá com QR pessoal: a higienização lê no
            carrinho e a camareira, no vestir (RF10).
          </p>
        </div>
        <Button onClick={() => setEditando('novo')}>
          <Plus className="size-4" />
          Nova colaboradora
        </Button>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {(['TODAS', 'HIGIENIZACAO', 'CAMAREIRA'] as const).map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filtro === f ? 'default' : 'outline'}
            onClick={() => setFiltro(f)}
          >
            {f === 'TODAS' ? 'Todas' : FUNCOES_COLABORADORA[f]}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden sm:table-cell">Matrícula</TableHead>
                <TableHead>Função</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {colaboradoras.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium hover:underline"
                      onClick={() => setEditando(c)}
                    >
                      {c.nome}
                    </button>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{c.matricula ?? '—'}</TableCell>
                  <TableCell>{FUNCOES_COLABORADORA[c.funcao] ?? c.funcao}</TableCell>
                  <TableCell>
                    <Badge variant={c.ativo ? 'secondary' : 'outline'}>
                      {c.ativo ? 'Ativa' : 'Inativa'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Imprimir crachá com o QR pessoal"
                        onClick={() => void imprimirCracha(c)}
                      >
                        <IdCard className="size-4" />
                        Crachá
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Copiar código do QR (uso de teste)"
                        onClick={() => {
                          navigator.clipboard.writeText(c.qrToken).catch(() => {});
                          toast.info('Código do QR copiado.');
                        }}
                      >
                        <Copy className="size-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {colaboradoras.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Nenhuma colaboradora cadastrada.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editando !== null && (
        <FormularioColaboradora
          aberto
          aoFechar={(resultado) => {
            setEditando(null);
            if (resultado?.qrToken) {
              toast.info('Novo QR gerado. Imprima o crachá atualizado.', {
                duration: 8000,
              });
            }
          }}
          colaboradora={editando === 'novo' ? null : editando}
        />
      )}
    </div>
  );
}

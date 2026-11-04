import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ErroApi } from '@/lib/api';
import { useLeitos, useSetores, type Leito } from '@/lib/dados';
import { BadgeEstadoLeito } from '@/components/estado-leito';
import { baixarPdf, gerarPdfEtiquetasLeitos } from '@/lib/etiquetas';

function FormularioLeito({
  aberto,
  aoFechar,
  setorId,
  leito,
  setores,
}: {
  aberto: boolean;
  aoFechar: () => void;
  setorId: string | null;
  leito: Leito | null;
  setores: { id: string; nome: string }[];
}): ReactNode {
  const client = useQueryClient();
  const [setor, setSetor] = useState<string | null>(leito?.setor_id ?? setorId ?? null);
  const [identificacao, setIdentificacao] = useState(leito?.identificacao ?? '');
  const [descricao, setDescricao] = useState(leito?.descricao_acomodacao ?? '');
  const [codigoMv, setCodigoMv] = useState(leito?.codigo_mv ?? '');
  const [ativo, setAtivo] = useState(leito?.ativo ?? true);

  // Mapa id -> rótulo para o Base UI resolver o texto do Select.Value
  // (sem items ele exibe o valor cru, ex.: o UUID do registro).
  const itensSetor = Object.fromEntries(setores.map((s) => [s.id, s.nome]));

  const salvar = useMutation({
    mutationFn: async () => {
      const corpo = {
        setorId: setor ?? '',
        identificacao: identificacao.trim().toUpperCase().replace(/\s+/g, ''),
        descricaoAcomodacao: descricao.trim() === '' ? null : descricao.trim(),
        codigoMv: codigoMv.trim() === '' ? null : codigoMv.trim(),
        ativo,
      };
      if (leito) {
        return apiFetch(`/leitos/${leito.id}`, { method: 'PATCH', body: JSON.stringify(corpo) });
      }
      return apiFetch('/leitos', { method: 'POST', body: JSON.stringify(corpo) });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['leitos'] });
      void client.invalidateQueries({ queryKey: ['leitos-qr'] });
      toast.success(leito ? 'Leito atualizado.' : 'Leito criado.');
      aoFechar();
    },
    onError: (excecao) => {
      toast.error(
        excecao instanceof ErroApi
          ? excecao.codigo === 'LEITO_DUPLICADO'
            ? 'Já existe leito com esta identificação no setor (HU10).'
            : excecao.mensagem
          : 'Falha ao salvar o leito.',
      );
    },
  });

  async function enviar(evento: FormEvent): Promise<void> {
    evento.preventDefault();
    if (!setor) {
      toast.error('Selecione o setor do leito.');
      return;
    }
    if (identificacao.trim() === '') {
      toast.error('Informe a identificação do leito.');
      return;
    }
    await salvar.mutateAsync();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{leito ? 'Editar leito' : 'Novo leito'}</DialogTitle>
          <DialogDescription>
            A identificação é normalizada (maiúsculas, sem espaços) e deve ser única no setor
            (HU10).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Setor</Label>
            <Select value={setor} onValueChange={(v) => setSetor(v ?? null)} items={itensSetor}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecione o setor" />
              </SelectTrigger>
              <SelectContent>
                {setores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="leito-identificacao">Identificação</Label>
            <Input
              id="leito-identificacao"
              required
              value={identificacao}
              onChange={(e) => setIdentificacao(e.target.value)}
              placeholder="Ex.: 201-A"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="leito-descricao">Descrição da acomodação (opcional)</Label>
            <Input
              id="leito-descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Apartamento, Enfermaria, UTI"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="leito-mv">Código no sistema hospitalar (opcional)</Label>
            <Input id="leito-mv" value={codigoMv} onChange={(e) => setCodigoMv(e.target.value)} />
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

export function PaginaLeitos(): ReactNode {
  const consultaSetores = useSetores();
  const [setorFiltro, setSetorFiltro] = useState<string | null>(null);
  const consulta = useLeitos(setorFiltro ?? undefined);
  const client = useQueryClient();

  const [formulario, setFormulario] = useState<{ leito: Leito | null } | null>(null);
  const [reemitindo, setReemitindo] = useState<Leito | null>(null);

  const setores = consultaSetores.data ?? [];
  const leitos = consulta.data ?? [];

  // Mapa id -> rótulo para o Base UI resolver o texto do Select.Value
  // (sem items ele exibe o valor cru, ex.: o UUID do registro).
  const itensSetor = Object.fromEntries(setores.map((s) => [s.id, s.nome]));

  const reemitir = useMutation({
    mutationFn: async (leitoId: string) =>
      apiFetch<{ qrToken: string }>(`/leitos/${leitoId}/qr`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['leitos'] });
      void client.invalidateQueries({ queryKey: ['leitos-qr'] });
      toast.success('QR reemitido. Imprima a nova etiqueta e fixe no leito (RF12).');
      setReemitindo(null);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao reemitir o QR.');
    },
  });

  async function imprimirEtiqueta(leito: Leito): Promise<void> {
    try {
      const dados = await apiFetch<{ qrToken: string }>(`/leitos/${leito.id}/qr`);
      const pdf = await gerarPdfEtiquetasLeitos(leito.setor, [
        { ...leito, qr_token: dados.qrToken },
      ]);
      baixarPdf(pdf, `etiqueta-${leito.identificacao}.pdf`);
      toast.success('Etiqueta gerada.');
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao gerar a etiqueta.');
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Leitos</h1>
          <p className="text-sm text-muted-foreground">
            Cadastro por setor, com QR code para o carrinho de higienização (RF08/RF09).
          </p>
        </div>
        <Button onClick={() => setFormulario({ leito: null })} disabled={setores.length === 0}>
          <Plus className="size-4" />
          Novo leito
        </Button>
      </div>

      <div className="mb-4 max-w-xs">
        <Label>Filtrar por setor</Label>
        <Select
          value={setorFiltro ?? ''}
          onValueChange={(v) => setSetorFiltro(v ? v : null)}
          items={{ '': 'Todos os setores', ...itensSetor }}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos os setores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Todos os setores</SelectItem>
            {setores.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Identificação</TableHead>
                <TableHead className="hidden sm:table-cell">Setor</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="hidden md:table-cell">Reserva atual</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leitos.map((leito) => (
                <TableRow key={leito.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium hover:underline"
                      onClick={() => setFormulario({ leito })}
                    >
                      {leito.identificacao}
                    </button>
                    {!leito.ativo && (
                      <Badge variant="outline" className="ml-2">
                        Inativo
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{leito.setor}</TableCell>
                  <TableCell>
                    <BadgeEstadoLeito estado={leito.estado} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {leito.reserva_id
                      ? `${leito.reserva_paciente} (${leito.reserva_atendimento})`
                      : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Imprimir etiqueta atual"
                        onClick={() => void imprimirEtiqueta(leito)}
                      >
                        <QrCode className="size-4" />
                        Etiqueta
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Reemitir QR (invalida o anterior)"
                        onClick={() => setReemitindo(leito)}
                      >
                        Reemitir QR
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {leitos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    Nenhum leito cadastrado neste filtro.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {formulario && (
        <FormularioLeito
          aberto
          aoFechar={() => setFormulario(null)}
          setorId={setorFiltro}
          leito={formulario.leito}
          setores={setores}
        />
      )}

      <Dialog open={reemitindo !== null} onOpenChange={(v) => !v && setReemitindo(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reemitir QR do leito {reemitindo?.identificacao}?</DialogTitle>
            <DialogDescription>
              O QR atual deixa de funcionar (RF12). Imprima e fixe a nova etiqueta no leito.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReemitindo(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={reemitir.isPending}
              onClick={() => reemitindo && reemitir.mutate(reemitindo.id)}
            >
              {reemitir.isPending ? 'Reemitindo...' : 'Reemitir QR'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

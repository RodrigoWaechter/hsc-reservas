import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Wrench, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api';
import { formatarDataHora } from '@/lib/decorrido';
import { cn } from '@/lib/utils';
import type { ChecklistPreenchido, RespostaChecklistPreenchido } from '@/lib/tipos';

function dataLocal(deslocamentoDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + deslocamentoDias);
  return d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

function DetalheChecklist({
  checklist,
  aoFechar,
}: {
  checklist: ChecklistPreenchido;
  aoFechar: () => void;
}): ReactNode {
  const consulta = useQuery({
    queryKey: ['checklists', checklist.id],
    queryFn: () =>
      apiFetch<RespostaChecklistPreenchido[]>(`/relatorios/checklists/${checklist.id}`),
  });
  const grupos = new Map<string, RespostaChecklistPreenchido[]>();
  for (const r of consulta.data ?? []) grupos.set(r.grupo, [...(grupos.get(r.grupo) ?? []), r]);

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && aoFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Checklist do leito {checklist.leito}</DialogTitle>
          <DialogDescription>
            {checklist.codigo_documento} · {formatarDataHora(checklist.preenchido_em)} ·{' '}
            {checklist.camareira ?? '—'}
          </DialogDescription>
        </DialogHeader>
        {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
        {[...grupos.entries()].map(([grupo, itens]) => (
          <div key={grupo} className="flex flex-col gap-1">
            {grupos.size > 1 && <p className="mt-2 text-sm font-semibold">{grupo}</p>}
            {itens.map((r) => (
              <div
                key={r.ordem}
                className={cn(
                  'rounded-md border px-3 py-2 text-sm',
                  (r.conforme === false || r.manutencao) && 'border-amber-300 bg-amber-50',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>{r.descricao}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {r.conforme ? (
                      <Badge variant="secondary">
                        <Check className="size-3" />
                        Conforme
                      </Badge>
                    ) : (
                      <Badge variant="destructive">
                        <X className="size-3" />
                        Não
                      </Badge>
                    )}
                    {r.manutencao && (
                      <Badge className="bg-amber-500 text-white">
                        <Wrench className="size-3" />
                        Manutenção
                      </Badge>
                    )}
                  </span>
                </div>
                {r.observacao && (
                  <p className="mt-1 text-xs text-muted-foreground">{r.observacao}</p>
                )}
              </div>
            ))}
          </div>
        ))}
        {checklist.observacao && (
          <p className="mt-2 text-sm">
            <span className="font-semibold">Observação geral: </span>
            {checklist.observacao}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PaginaChecklists(): ReactNode {
  const [de, setDe] = useState(dataLocal(-7));
  const [ate, setAte] = useState(dataLocal());
  const [busca, setBusca] = useState('');
  const [soProblemas, setSoProblemas] = useState(false);
  const [aberto, setAberto] = useState<ChecklistPreenchido | null>(null);

  const consulta = useQuery({
    queryKey: ['checklists', de, ate],
    queryFn: () => apiFetch<ChecklistPreenchido[]>(`/relatorios/checklists?de=${de}&ate=${ate}`),
    enabled: de <= ate,
  });

  const termo = busca.trim().toLowerCase();
  const linhas = (consulta.data ?? []).filter(
    (c) =>
      (!soProblemas || c.nao_conformes > 0 || c.manutencao > 0) &&
      (!termo ||
        c.leito.toLowerCase().includes(termo) ||
        c.setor.toLowerCase().includes(termo) ||
        (c.camareira ?? '').toLowerCase().includes(termo)),
  );

  return (
    <div className="ampliar-toque mx-auto max-w-5xl">
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Checklists</h1>
        <p className="text-sm text-muted-foreground">
          Checklists preenchidos pelas camareiras ao entregar o leito. Clique em um para ver as
          respostas.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <div className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
            <label className="flex flex-col gap-1 text-sm">
              De
              <Input type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Até
              <Input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Buscar
              <Input
                placeholder="Leito, setor ou camareira"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <Button
              variant={soProblemas ? 'default' : 'outline'}
              onClick={() => setSoProblemas((v) => !v)}
            >
              <Wrench className="size-4" />
              Só com problema
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Leito</TableHead>
                <TableHead className="hidden sm:table-cell">Setor</TableHead>
                <TableHead className="hidden lg:table-cell">Formulário</TableHead>
                <TableHead className="hidden sm:table-cell">Camareira</TableHead>
                <TableHead className="text-right">
                  <span className="sm:hidden">Não conf.</span>
                  <span className="hidden sm:inline">Não conformes</span>
                </TableHead>
                <TableHead className="text-right">
                  <span className="sm:hidden">Manut.</span>
                  <span className="hidden sm:inline">Manutenção</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => setAberto(c)}>
                  <TableCell>{formatarDataHora(c.preenchido_em)}</TableCell>
                  <TableCell className="font-semibold">{c.leito}</TableCell>
                  <TableCell className="hidden sm:table-cell">{c.setor}</TableCell>
                  <TableCell className="hidden lg:table-cell">{c.codigo_documento}</TableCell>
                  <TableCell className="hidden sm:table-cell">{c.camareira ?? '—'}</TableCell>
                  <TableCell className={cn('text-right', c.nao_conformes > 0 && 'text-red-700')}>
                    {c.nao_conformes}
                  </TableCell>
                  <TableCell className={cn('text-right', c.manutencao > 0 && 'text-amber-700')}>
                    {c.manutencao}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {consulta.data && linhas.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum checklist nesse período.</p>
          )}
        </CardContent>
      </Card>
      {aberto && <DetalheChecklist checklist={aberto} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

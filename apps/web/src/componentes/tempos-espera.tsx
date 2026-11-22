import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

interface Espera {
  id: string;
  leito: string;
  iniciada_em: string;
  espera_minutos: number;
}

function dataLocal(deslocamentoDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + deslocamentoDias);
  return d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

function minutos(valor: number): string {
  if (valor < 60) return `${valor} min`;
  const m = valor % 60;
  return `${Math.floor(valor / 60)}h${m ? ` ${m}min` : ''}`;
}

function Bloco({ titulo, lista }: { titulo: string; lista: Espera[] }): ReactNode {
  const media = lista.length
    ? Math.round(lista.reduce((a, l) => a + l.espera_minutos, 0) / lista.length)
    : null;
  return (
    <Card className="flex-1">
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
        <p className="text-3xl font-semibold tabular-nums">
          {media === null ? '—' : minutos(media)}
        </p>
        <p className="text-xs text-muted-foreground">média do período</p>
      </CardHeader>
      <CardContent>
        {lista.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum leito no período.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Leito</TableHead>
                <TableHead>Começou</TableHead>
                <TableHead className="text-right">Espera</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-semibold">{l.leito}</TableCell>
                  <TableCell>{formatarDataHora(l.iniciada_em)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {minutos(l.espera_minutos)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function TemposEspera(): ReactNode {
  const [de, setDe] = useState(() => dataLocal(-7));
  const [ate, setAte] = useState(() => dataLocal());
  const consulta = useQuery({
    queryKey: ['demandas', 'esperas', de, ate],
    queryFn: () =>
      apiFetch<{ higienizacao: Espera[]; camareira: Espera[] }>(
        `/relatorios/esperas?de=${de}&ate=${ate}`,
      ),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">
          Quanto cada leito esperou até a limpeza ou o vestir começar.
        </p>
        <Input
          type="date"
          aria-label="De"
          className="w-auto"
          value={de}
          onChange={(e) => setDe(e.target.value)}
        />
        <span className="text-sm text-muted-foreground">até</span>
        <Input
          type="date"
          aria-label="Até"
          className="w-auto"
          value={ate}
          onChange={(e) => setAte(e.target.value)}
        />
      </div>
      {consulta.isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
      {consulta.isError && (
        <p className="text-sm text-destructive">Não foi possível carregar os tempos.</p>
      )}
      <div className="flex flex-col gap-4 md:flex-row md:items-start">
        <Bloco
          titulo="Higienização: da designação até começar"
          lista={consulta.data?.higienizacao ?? []}
        />
        <Bloco
          titulo="Camareira: do leito limpo até começar"
          lista={consulta.data?.camareira ?? []}
        />
      </div>
    </div>
  );
}

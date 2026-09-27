import { useState } from 'react';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ErroApi } from '@/lib/api';
import { useColaboradoras, useLeitosComQr, useSetores } from '@/lib/dados';
import type { Leito, Colaboradora } from '@/lib/dados';
import { baixarPdf, gerarPdfCrachas, gerarPdfEtiquetasLeitos } from '@/lib/etiquetas';
import { toast } from 'sonner';

export function PaginaEtiquetas(): ReactNode {
  const consultaSetores = useSetores();
  const consultaColaboradoras = useColaboradoras();
  const [setor, setSetor] = useState<string | null>(null);
  const consultaLeitos = useLeitosComQr(setor ?? undefined);
  const [selecionadas, setSelecionadas] = useState<Record<string, boolean>>({});
  const [gerando, setGerando] = useState(false);

  const setores = consultaSetores.data ?? [];
  const leitos = consultaLeitos.data ?? [];
  const colaboradoras = consultaColaboradoras.data ?? [];

  // Mapa id -> rótulo para o Base UI resolver o texto do Select.Value
  // (sem items ele exibe o valor cru, ex.: o UUID do registro).
  const itensSetor: Record<string, string> = {
    '': 'Todos os setores',
    ...Object.fromEntries(setores.map((s) => [s.id, s.nome])),
  };

  const selecionadasLista = colaboradoras.filter((c) => selecionadas[c.id] && c.ativo);

  async function gerarEtiquetas(titulo: string, lista: Leito[]): Promise<void> {
    setGerando(true);
    try {
      const pdf = await gerarPdfEtiquetasLeitos(titulo, lista);
      baixarPdf(pdf, `etiquetas-leitos-${titulo.toLowerCase().replace(/\s+/g, '-')}.pdf`);
      toast.success('PDF de etiquetas gerado.');
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao gerar o PDF.');
    } finally {
      setGerando(false);
    }
  }

  async function gerarCrachas(lista: Colaboradora[]): Promise<void> {
    setGerando(true);
    try {
      const pdf = await gerarPdfCrachas(lista);
      baixarPdf(pdf, 'crachas-higienizacao.pdf');
      toast.success('PDF de crachás gerado.');
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao gerar o PDF.');
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Etiquetas QR</h1>
        <p className="text-sm text-muted-foreground">
          Geração e impressão em PDF para os leitos e crachás das colaboradoras (RF11).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Etiquetas de leito</CardTitle>
          <CardDescription>
            Cada etiqueta traz o QR code e o código em texto, para colar no leito.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="max-w-xs">
            <Label>Escopo</Label>
            <Select
              value={setor ?? ''}
              onValueChange={(v) => setSetor(v === '' ? null : v)}
              items={itensSetor}
            >
              <SelectTrigger>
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
          <p className="text-sm text-muted-foreground">
            {leitos.length} leito(s) — {leitos.filter((l) => l.ativo).length} ativo(s)
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={gerando || leitos.length === 0 || setor === null}
              onClick={() =>
                setor &&
                void gerarEtiquetas(setores.find((s) => s.id === setor)?.nome ?? 'setor', leitos)
              }
            >
              Gerar PDF do setor
            </Button>
            <Button
              variant="outline"
              disabled={gerando || leitos.length === 0}
              onClick={() => void gerarEtiquetas('todos', leitos)}
            >
              Gerar PDF de todos
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Crachás das higienizadoras</CardTitle>
          <CardDescription>
            QR pessoal de cada colaboradora, para iniciar limpezas no carrinho.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            {colaboradoras.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={Boolean(selecionadas[c.id])}
                  disabled={!c.ativo}
                  onChange={(e) =>
                    setSelecionadas((atual) => ({ ...atual, [c.id]: e.target.checked }))
                  }
                />
                <span className={c.ativo ? '' : 'text-muted-foreground'}>
                  {c.nome}
                  {!c.ativo && ' (inativa)'}
                </span>
              </label>
            ))}
            {colaboradoras.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma colaboradora cadastrada.</p>
            )}
          </div>
          <Button
            variant="outline"
            disabled={gerando || selecionadasLista.length === 0}
            onClick={() => void gerarCrachas(selecionadasLista)}
          >
            Gerar PDF dos crachás ({selecionadasLista.length})
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

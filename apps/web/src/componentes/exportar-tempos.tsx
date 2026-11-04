import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import { FileSpreadsheet } from 'lucide-react';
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
import { gerarXlsxTempos, nomeAbaTempos, nomeArquivoTempos } from '@/lib/planilha-tempos';
import type { LinhaTemposHigienizacao } from '@/lib/tipos';

function hojeLocal(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function baixar(conteudo: ArrayBuffer, nome: string): void {
  const blob = new Blob([conteudo], { type: TIPO_XLSX });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BotaoExportarTempos(): ReactNode {
  const hoje = hojeLocal();
  const [aberto, setAberto] = useState(false);
  const [de, setDe] = useState(`${hoje.slice(0, 8)}01`);
  const [ate, setAte] = useState(hoje);
  const [baixando, setBaixando] = useState(false);

  async function exportar(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (de > ate) {
      toast.error('A data inicial deve ser antes da final.');
      return;
    }
    setBaixando(true);
    try {
      const linhas = await apiFetch<LinhaTemposHigienizacao[]>(
        `/relatorios/tempos-higienizacao?de=${de}&ate=${ate}`,
      );
      if (linhas.length === 0) {
        toast.info('Nenhuma limpeza finalizada nesse período.');
        return;
      }
      const { modeloPlanilhaTempos } = await import('@/lib/modelo-planilha-tempos');
      const modelo = modeloPlanilhaTempos();
      baixar(
        await gerarXlsxTempos(linhas, modelo, nomeAbaTempos(de, ate)),
        nomeArquivoTempos(de, ate),
      );
      toast.success(`Planilha gerada com ${linhas.length} registros.`);
      setAberto(false);
    } catch (excecao) {
      console.error('Falha ao gerar a planilha de tempos', excecao);
      const detalhe =
        excecao instanceof ErroApi
          ? excecao.mensagem
          : excecao instanceof Error
            ? excecao.message
            : String(excecao);
      toast.error(`Falha ao gerar a planilha: ${detalhe}`);
    } finally {
      setBaixando(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}>
        <FileSpreadsheet className="size-4" />
        Exportar planilha de tempos
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Exportar planilha de tempos</DialogTitle>
            <DialogDescription>
              Mesma planilha de controle de tempos da higienização, com os registros do período.
              Abre no Excel.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void exportar(e)} className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="tempos-de">De</Label>
                <Input
                  id="tempos-de"
                  type="date"
                  value={de}
                  max={ate}
                  onChange={(e) => setDe(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="tempos-ate">Até</Label>
                <Input
                  id="tempos-ate"
                  type="date"
                  value={ate}
                  min={de}
                  onChange={(e) => setAte(e.target.value)}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={baixando}>
                {baixando ? 'Gerando…' : 'Baixar planilha'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

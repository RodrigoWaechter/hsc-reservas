import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Camera, Download, ImageOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ErroApi } from '@/lib/api';
import { comprimirFoto, useUrlFoto, type FotoTicket } from '@/lib/tickets';

const MAXIMO_FOTOS = 6;

/**
 * Tira (ou escolhe) fotos. No tablet, `capture` abre a câmera do Android direto,
 * sem precisar de HTTPS (diferente da leitura de QR ao vivo).
 */
export function SeletorFotos({
  fotos,
  aoMudar,
  rotulo = 'Tirar foto',
}: {
  fotos: string[];
  aoMudar: (fotos: string[]) => void;
  rotulo?: string;
}): ReactNode {
  const entrada = useRef<HTMLInputElement>(null);
  const [preparando, setPreparando] = useState(false);

  async function aoEscolher(lista: FileList | null): Promise<void> {
    if (!lista || lista.length === 0) return;
    setPreparando(true);
    const novas: string[] = [];
    for (const arquivo of Array.from(lista).slice(0, MAXIMO_FOTOS - fotos.length)) {
      try {
        novas.push(await comprimirFoto(arquivo));
      } catch (e) {
        toast.error(e instanceof ErroApi ? e.mensagem : 'Não foi possível usar a foto.');
      }
    }
    setPreparando(false);
    if (entrada.current) entrada.current.value = '';
    aoMudar([...fotos, ...novas]);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {fotos.map((foto, i) => (
          <div key={i} className="relative size-20 overflow-hidden rounded-md border">
            <img src={foto} alt={`Foto ${i + 1}`} className="size-full object-cover" />
            <button
              type="button"
              className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white"
              aria-label={`Remover foto ${i + 1}`}
              onClick={() => aoMudar(fotos.filter((_, j) => j !== i))}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {fotos.length < MAXIMO_FOTOS && (
          <Button
            type="button"
            variant="outline"
            className="size-20 flex-col gap-1 text-xs"
            disabled={preparando}
            onClick={() => entrada.current?.click()}
          >
            <Camera className="size-5" />
            {preparando ? 'Preparando…' : rotulo}
          </Button>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => void aoEscolher(e.target.files)}
      />
    </div>
  );
}

function Miniatura({
  ticketId,
  foto,
  nomeArquivo,
  aoAbrir,
}: {
  ticketId: string;
  foto: FotoTicket;
  nomeArquivo: string;
  aoAbrir: (url: string) => void;
}): ReactNode {
  const url = useUrlFoto(ticketId, foto.id);
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        className="flex size-24 items-center justify-center overflow-hidden rounded-md border bg-muted"
        onClick={() => url && aoAbrir(url)}
        aria-label="Ampliar foto"
      >
        {url ? (
          <img src={url} alt="Foto do ticket" className="size-full object-cover" />
        ) : (
          <ImageOff className="size-5 text-muted-foreground" />
        )}
      </button>
      {url && (
        // Salva a foto para anexar no sistema interno do hospital.
        <a
          href={url}
          download={nomeArquivo}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-primary hover:bg-accent"
        >
          <Download className="size-3.5" />
          Baixar
        </a>
      )}
    </div>
  );
}

export function GaleriaFotos({
  ticketId,
  numero,
  fotos,
  rotulo = 'foto',
}: {
  ticketId: string;
  numero: number;
  fotos: FotoTicket[];
  rotulo?: string;
}): ReactNode {
  const [ampliada, setAmpliada] = useState<string | null>(null);
  if (fotos.length === 0) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {fotos.map((f, i) => (
          <Miniatura
            key={f.id}
            ticketId={ticketId}
            foto={f}
            nomeArquivo={`ticket-${numero}-${rotulo}-${i + 1}.jpg`}
            aoAbrir={setAmpliada}
          />
        ))}
      </div>
      <Dialog open={ampliada !== null} onOpenChange={(v) => !v && setAmpliada(null)}>
        <DialogContent className="max-w-3xl p-2">
          <DialogTitle className="sr-only">Foto ampliada</DialogTitle>
          {ampliada && (
            <img
              src={ampliada}
              alt="Foto ampliada"
              className="max-h-[80dvh] w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

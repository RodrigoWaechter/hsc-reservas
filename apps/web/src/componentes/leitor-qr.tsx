import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import type { IScannerControls } from '@zxing/browser';

interface Dispositivo {
  deviceId: string;
  label: string;
}

function mensagemErro(excecao: unknown): string {
  const nome = excecao instanceof Error ? excecao.name : '';
  if (nome === 'NotAllowedError' || nome === 'SecurityError') {
    return 'Câmera bloqueada. Permita o acesso à câmera nas configurações do navegador e tente de novo (RF40).';
  }
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') {
    return 'Nenhuma câmera disponível neste aparelho (RF40).';
  }
  if (nome === 'NotReadableError') {
    return 'A câmera está em uso por outro aplicativo (RF40).';
  }
  return 'Não foi possível abrir a câmera (RF40).';
}

function rotuloDispositivo(d: MediaDeviceInfo, indice: number): string {
  if (d.label) return d.label;
  return `Câmera ${indice + 1}`;
}

export function LeitorQr({
  ativo,
  onResult,
  legenda,
}: {
  ativo: boolean;
  onResult: (texto: string) => void;
  legenda?: string;
}): ReactNode {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlesRef = useRef<IScannerControls | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const ultimoRef = useRef<string | null>(null);
  const ultimoEmRef = useRef(0);

  const [erro, setErro] = useState('');
  const [dispositivos, setDispositivos] = useState<Dispositivo[]>([]);
  const [dispositivoId, setDispositivoId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!ativo) return;
    let cancelado = false;

    async function iniciar(): Promise<void> {
      setErro('');
      try {
        const leitor = new BrowserQRCodeReader();
        const video = videoRef.current;
        if (!video) return;
        const controles = await leitor.decodeFromVideoDevice(
          dispositivoId,
          video,
          (resultado) => {
            if (!resultado) return;
            const texto = resultado.getText();
            const agora = Date.now();
            if (texto === ultimoRef.current && agora - ultimoEmRef.current < 2500) return;
            ultimoRef.current = texto;
            ultimoEmRef.current = agora;
            onResultRef.current(texto);
          },
        );
        if (cancelado) {
          controles.stop();
          return;
        }
        controlesRef.current = controles;
        const lista = await navigator.mediaDevices.enumerateDevices();
        if (!cancelado) {
          setDispositivos(
            lista
              .filter((d) => d.kind === 'videoinput')
              .map((d, indice) => ({ deviceId: d.deviceId, label: rotuloDispositivo(d, indice) })),
          );
        }
      } catch (excecao) {
        if (!cancelado) setErro(mensagemErro(excecao));
      }
    }

    void iniciar();
    return () => {
      cancelado = true;
      controlesRef.current?.stop();
      controlesRef.current = null;
    };
  }, [ativo, dispositivoId]);

  return (
    <div className="relative overflow-hidden rounded-lg bg-black/90">
      <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-2">
        <p className="rounded-full bg-black/60 px-3 py-1 text-sm text-white">
          {legenda ?? 'Aponte para o QR code'}
        </p>
      </div>
      <div className="pointer-events-none absolute inset-8 rounded-lg border-2 border-white/50" />
      {erro && (
        <div className="absolute inset-0 flex items-center justify-center bg-red-950/80 p-6 text-center text-sm text-red-100">
          {erro}
        </div>
      )}
      {dispositivos.length > 1 && !erro && (
        <div className="absolute bottom-2 right-2">
          <select
            className="rounded-md bg-black/60 px-2 py-1 text-xs text-white"
            value={dispositivoId ?? ''}
            onChange={(e) => setDispositivoId(e.target.value || undefined)}
            aria-label="Câmera"
          >
            <option value="">Câmera padrão</option>
            {dispositivos.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

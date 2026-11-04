export type SituacaoMeta = 'dentro' | 'atencao' | 'fora';

export const LIMITE_ATENCAO = 0.8;

export function situacaoMeta(decorridoMs: number, metaMinutos: number | null): SituacaoMeta | null {
  if (metaMinutos === null || metaMinutos <= 0) return null;
  const meta = metaMinutos * 60000;
  if (decorridoMs > meta) return 'fora';
  if (decorridoMs >= meta * LIMITE_ATENCAO) return 'atencao';
  return 'dentro';
}

export function formatarCronometro(decorridoMs: number): string {
  const total = Math.max(0, Math.floor(decorridoMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dois = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`;
}

export function formatarMeta(minutos: number): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${dois(Math.floor(minutos / 60))}:${dois(minutos % 60)}`;
}

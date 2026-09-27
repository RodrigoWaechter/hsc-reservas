export function formatarDecorrido(iso: string | null | undefined, agora = new Date()): string {
  if (!iso) return '';
  const inicio = new Date(iso).getTime();
  const decorridoMs = agora.getTime() - inicio;
  if (decorridoMs <= 0) return 'agora';
  const minutos = Math.floor(decorridoMs / 60000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);
  if (dias >= 1) return `${dias}d ${horas % 24}h`;
  return `${horas}h ${minutos % 60}min`;
}

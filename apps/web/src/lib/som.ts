let contexto: AudioContext | null = null;

function obterContexto(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Construtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Construtor) return null;
  if (!contexto) contexto = new Construtor();
  if (contexto.state === 'suspended') void contexto.resume();
  return contexto;
}

function tocar(tons: { frequencia: number; inicio: number; duracao: number }[]): void {
  const ctx = obterContexto();
  if (!ctx) return;
  const agora = ctx.currentTime;
  for (const tom of tons) {
    const oscilador = ctx.createOscillator();
    const ganho = ctx.createGain();
    oscilador.type = 'sine';
    oscilador.frequency.value = tom.frequencia;
    ganho.gain.setValueAtTime(0, agora + tom.inicio);
    ganho.gain.linearRampToValueAtTime(0.18, agora + tom.inicio + 0.02);
    ganho.gain.setValueAtTime(0.18, agora + tom.inicio + tom.duracao - 0.03);
    ganho.gain.linearRampToValueAtTime(0, agora + tom.inicio + tom.duracao);
    oscilador.connect(ganho);
    ganho.connect(ctx.destination);
    oscilador.start(agora + tom.inicio);
    oscilador.stop(agora + tom.inicio + tom.duracao);
  }
}

export function tocarNovoPedido(): void {
  tocar([
    { frequencia: 660, inicio: 0, duracao: 0.12 },
    { frequencia: 880, inicio: 0.16, duracao: 0.12 },
  ]);
}

export function tocarLeitoPronto(): void {
  tocar([
    { frequencia: 880, inicio: 0, duracao: 0.12 },
    { frequencia: 1100, inicio: 0.16, duracao: 0.12 },
    { frequencia: 1320, inicio: 0.32, duracao: 0.18 },
  ]);
}

export function tocarSucesso(): void {
  tocar([
    { frequencia: 880, inicio: 0, duracao: 0.1 },
    { frequencia: 1175, inicio: 0.12, duracao: 0.18 },
  ]);
}

export function tocarErro(): void {
  tocar([
    { frequencia: 330, inicio: 0, duracao: 0.15 },
    { frequencia: 262, inicio: 0.18, duracao: 0.2 },
  ]);
}

export function tocarBip(): void {
  tocar([{ frequencia: 1047, inicio: 0, duracao: 0.08 }]);
}

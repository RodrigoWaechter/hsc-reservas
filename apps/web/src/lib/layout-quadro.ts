export interface BlocoQuadro {
  id: string;
  leitos: number;
}

export interface LayoutQuadro {
  tamanho: number;
  paginas: string[][];
}

export const ASPECTO = 0.8;
const ESPACO = 8;
const ESPACO_BLOCO = 16;
const MARGEM = 17;

export function colunasDoSetor(leitos: number): number {
  if (leitos <= 2) return Math.max(leitos, 1);
  if (leitos <= 4) return 2;
  return Math.ceil(Math.sqrt(leitos * 1.3));
}

export function alturaCabecalho(tamanho: number): number {
  return Math.round(tamanho * 0.22) + 14;
}

export function medidas(leitos: number, tamanho: number): { largura: number; altura: number } {
  const colunas = colunasDoSetor(leitos);
  const linhas = Math.ceil(leitos / colunas);
  return {
    largura: colunas * tamanho + (colunas - 1) * ESPACO + 2 * MARGEM,
    altura:
      alturaCabecalho(tamanho) + linhas * tamanho * ASPECTO + (linhas - 1) * ESPACO + 2 * MARGEM,
  };
}

export function cabe(
  blocos: BlocoQuadro[],
  tamanho: number,
  largura: number,
  altura: number,
): boolean {
  let x = 0;
  let y = 0;
  let alturaLinha = 0;
  for (const bloco of blocos) {
    const m = medidas(bloco.leitos, tamanho);
    if (m.largura > largura) return false;
    if (x > 0 && x + m.largura > largura) {
      y += alturaLinha + ESPACO_BLOCO;
      x = 0;
      alturaLinha = 0;
    }
    x += m.largura + ESPACO_BLOCO;
    alturaLinha = Math.max(alturaLinha, m.altura);
  }
  return y + alturaLinha <= altura;
}

export function calcularLayout(
  blocos: BlocoQuadro[],
  largura: number,
  altura: number,
  limites = { maximo: 200, minimo: 48 },
): LayoutQuadro {
  const todos = blocos.map((b) => b.id);
  if (blocos.length === 0 || largura <= 0 || altura <= 0) {
    return { tamanho: limites.maximo, paginas: [todos] };
  }
  for (let t = limites.maximo; t >= limites.minimo; t -= 2) {
    if (cabe(blocos, t, largura, altura)) return { tamanho: t, paginas: [todos] };
  }
  const paginas: string[][] = [];
  let atual: BlocoQuadro[] = [];
  for (const bloco of blocos) {
    if (atual.length > 0 && !cabe([...atual, bloco], limites.minimo, largura, altura)) {
      paginas.push(atual.map((b) => b.id));
      atual = [];
    }
    atual.push(bloco);
  }
  if (atual.length > 0) paginas.push(atual.map((b) => b.id));
  return { tamanho: limites.minimo, paginas };
}

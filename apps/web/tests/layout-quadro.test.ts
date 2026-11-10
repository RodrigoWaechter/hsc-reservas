import { describe, expect, it } from 'vitest';
import { calcularLayout, colunasDoSetor } from '../src/lib/layout-quadro';

const tela = { largura: 1880, altura: 900 };

describe('Quadro de leitos que se adapta ao número de leitos', () => {
  it('distribui os leitos do setor em colunas como na referência', () => {
    expect([1, 2, 4, 6, 12].map(colunasDoSetor)).toEqual([1, 2, 2, 3, 4]);
  });

  it('poucos leitos ficam grandes e muitos leitos ficam menores, sem paginar', () => {
    const poucos = calcularLayout([{ id: 'a', leitos: 4 }], tela.largura, tela.altura);
    const hospital = calcularLayout(
      Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, leitos: i % 2 ? 12 : 4 })),
      tela.largura,
      tela.altura,
    );
    expect(poucos.tamanho).toBe(200);
    expect(hospital.tamanho).toBeLessThan(poucos.tamanho);
    expect(hospital.paginas).toHaveLength(1);
  });

  it('quando não cabe nem no tamanho mínimo, divide em páginas sem perder setor', () => {
    const blocos = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, leitos: 12 }));
    const layout = calcularLayout(blocos, tela.largura, tela.altura);
    expect(layout.tamanho).toBe(48);
    expect(layout.paginas.length).toBeGreaterThan(1);
    expect(layout.paginas.flat()).toEqual(blocos.map((b) => b.id));
  });
});

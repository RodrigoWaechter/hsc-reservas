import { describe, expect, it } from 'vitest';
import { formatarCronometro, formatarMeta, situacaoMeta } from '../src/lib/meta-tempo';

const min = (m: number) => m * 60000;

describe('Cronômetro com meta de tempo', () => {
  it('classifica pelo percentual da meta', () => {
    expect(situacaoMeta(min(10), 40)).toBe('dentro');
    expect(situacaoMeta(min(32), 40)).toBe('atencao');
    expect(situacaoMeta(min(40), 40)).toBe('atencao');
    expect(situacaoMeta(min(41), 40)).toBe('fora');
    expect(situacaoMeta(min(10), null)).toBeNull();
  });

  it('formata o tempo como relógio e a meta como na planilha', () => {
    expect(formatarCronometro(65000)).toBe('01:05');
    expect(formatarCronometro(min(62) + 9000)).toBe('1:02:09');
    expect(formatarCronometro(-5000)).toBe('00:00');
    expect(formatarMeta(70)).toBe('01:10');
    expect(formatarMeta(40)).toBe('00:40');
  });
});

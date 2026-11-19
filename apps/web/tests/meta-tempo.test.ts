import { describe, expect, it } from 'vitest';
import { situacaoMeta } from '../src/lib/meta-tempo';

const min = (m: number) => m * 60000;

describe('Cronômetro com meta de tempo', () => {
  it('classifica pelo percentual da meta', () => {
    expect(situacaoMeta(min(10), 40)).toBe('dentro');
    expect(situacaoMeta(min(32), 40)).toBe('atencao');
    expect(situacaoMeta(min(40), 40)).toBe('atencao');
    expect(situacaoMeta(min(41), 40)).toBe('fora');
    expect(situacaoMeta(min(10), null)).toBeNull();
  });
});

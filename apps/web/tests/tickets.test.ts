import { describe, expect, it } from 'vitest';
import {
  avisoTicket,
  estadosPendentes,
  temposPorEtapa,
  textoParaSistemaInterno,
  ticketAberto,
} from '../src/lib/logica-tickets';

describe('ticket registrado no sistema interno', () => {
  it('conta como encerrado', () => {
    expect(ticketAberto({ estado: 'REGISTRADO' })).toBe(false);
    expect(ticketAberto({ estado: 'ABERTO' })).toBe(true);
  });

  it('não soma tempo de etapa depois de registrado', () => {
    const tempos = temposPorEtapa(
      [
        { estado_novo: 'ABERTO', ocorrido_em: '2026-11-24T10:00:00Z' },
        { estado_novo: 'REGISTRADO', ocorrido_em: '2026-11-24T10:30:00Z' },
      ],
      new Date('2026-11-24T15:00:00Z').getTime(),
    );
    expect(tempos).toEqual([{ etapa: 'ABERTO', ms: 30 * 60_000 }]);
  });

  it('a gestão da higienização é avisada dos abertos, para registrar', () => {
    expect(estadosPendentes('GESTAO_HIGIENIZACAO')).toEqual(['ABERTO']);
    expect(avisoTicket('GESTAO_HIGIENIZACAO', 'ABERTO')).toBe('para registrar');
    expect(avisoTicket('GESTAO_MANUTENCAO', 'ABERTO')).toBe('para encaminhar');
    expect(estadosPendentes('NIR')).toBeUndefined();
  });

  it('monta o texto para colar no sistema interno', () => {
    const texto = textoParaSistemaInterno({
      numero: 12,
      leito: '304A',
      setor: 'ASF Clínico',
      local: null,
      descricao: 'Grade da cama solta',
      aberto_por_nome: 'Beatriz',
      aberto_em: '2026-11-24T13:05:00Z',
      origem: 'CHECKLIST',
      lista_fotos: [{ id: 'a', etapa: 'ABERTURA', enviada_em: '2026-11-24T13:05:00Z' }],
    });
    const linhas = texto.split('\n');
    expect(linhas[0]).toBe('Ticket #12');
    expect(linhas[1]).toBe('Local: Leito 304A · ASF Clínico');
    expect(linhas[2]).toBe('Problema: Grade da cama solta');
    expect(linhas[3]).toMatch(
      /^Aberto por Beatriz em \d{2}\/\d{2}\/2026.* · pelo checklist do vestir$/,
    );
    expect(linhas[4]).toBe('Fotos: 1');
  });

  it('sem fotos e fora de leito', () => {
    const texto = textoParaSistemaInterno({
      numero: 3,
      leito: null,
      setor: null,
      local: 'Corredor do 4º andar',
      descricao: 'Piso solto',
      aberto_por_nome: 'Gestão',
      aberto_em: '2026-11-24T13:05:00Z',
      origem: 'AVULSO',
      lista_fotos: [],
    });
    expect(texto.split('\n')).toHaveLength(4);
    expect(texto).toContain('Local: Corredor do 4º andar');
    expect(texto).not.toContain('checklist');
  });
});

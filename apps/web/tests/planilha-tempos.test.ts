import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { calcularLinha, gerarXlsxTempos, nomeAbaTempos } from '../src/lib/planilha-tempos';
import { modeloPlanilhaTempos } from '../src/lib/modelo-planilha-tempos';
import type { LinhaTemposHigienizacao } from '../src/lib/tipos';

const modelo = modeloPlanilhaTempos();

const base: LinhaTemposHigienizacao = {
  data: '2026-09-01',
  leito: '309',
  setor: 'PEDIATRIA',
  tipo_limpeza: 'TERMINAL_COMPLETA',
  inicio_hig: '2026-09-01T11:30:00Z',
  termino_hig: '2026-09-01T12:20:00Z',
  inicio_vest: '2026-09-01T12:48:00Z',
  termino_vest: '2026-09-01T12:56:00Z',
  meta_limpeza: null,
  meta_vestir: null,
};

const minutos = (v: unknown) => {
  const dias = v instanceof Date ? (v.getTime() - Date.UTC(1899, 11, 30)) / 86400000 : Number(v);
  return Math.round(dias * 1440);
};

async function abrir(buffer: ArrayBuffer) {
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(buffer);
  return livro.worksheets[0];
}

describe('Modelo embutido', () => {
  it('é o mesmo arquivo .xlsx tirado da planilha original', () => {
    const arquivo = readFileSync(resolve(__dirname, '../src/lib/modelo-planilha-tempos.xlsx'));
    expect(Buffer.from(modeloPlanilhaTempos()).equals(arquivo)).toBe(true);
  });
});

describe('Planilha de tempos da higienização (cópia da planilha da Roberta)', () => {
  it('calcula os horários no fuso de Brasília', () => {
    expect(calcularLinha(base)).toMatchObject({
      inicioHig: 8 * 60 + 30,
      terminoHig: 9 * 60 + 20,
      tipoLimpeza: 'Limpeza Terminal',
      meta: 70,
    });
  });

  it('preenche o modelo original sem mudar cabeçalho, estilos e fórmulas', async () => {
    const original = await abrir(modelo);
    const aba = await abrir(
      await gerarXlsxTempos(
        [
          base,
          {
            ...base,
            leito: '251 a',
            setor: 'ALA SANTO ANTONIO',
            tipo_limpeza: 'LEITO',
            inicio_hig: null,
            termino_hig: null,
          },
        ],
        modelo,
        nomeAbaTempos('2026-09-01', '2026-09-30'),
      ),
    );

    expect(aba.name).toBe('setembro2026');
    for (const ref of [
      'A1',
      'D1',
      'J1',
      'L1',
      'N1',
      'A2',
      'C2',
      'G2',
      'J2',
      'L2',
      'M2',
      'N2',
      'G600',
    ]) {
      expect(aba.getCell(ref).style).toEqual(original.getCell(ref).style);
    }
    expect(aba.getRow(1).values).toEqual(original.getRow(1).values);
    expect(aba.getColumn(11).width).toBe(original.getColumn(11).width);
    expect(aba.getColumn(3).width).toBeGreaterThanOrEqual(22);
    expect(aba.getColumn(4).width).toBeGreaterThanOrEqual(19);

    expect(aba.getCell('B2').value).toBe(309);
    expect(aba.getCell('C2').value).toBe('PEDIATRIA');
    expect(aba.getCell('D2').value).toBe('Limpeza Terminal');
    expect(minutos(aba.getCell('E2').value)).toBe(8 * 60 + 30);
    expect(aba.getCell('G2').formula).toBe('F2-E2');
    expect(minutos(aba.getCell('G2').result)).toBe(50);
    expect(aba.getCell('L2').formula).toBe('H2-E2+K2');
    expect(minutos(aba.getCell('L2').result)).toBe(136);
    expect(minutos(aba.getCell('M2').value)).toBe(70);
    expect(aba.getCell('N2').result).toBe('Dentro da meta');

    expect(aba.getCell('B3').value).toBe('251 a');
    expect(aba.getCell('D3').value).toBe('Limpeza de Leito');
    expect(minutos(aba.getCell('G3').result)).toBe(0);

    expect(aba.getCell('A10').value).toBeNull();
    expect(aba.getCell('G10').formula).toBe('F10-E10');
    expect(minutos(aba.getCell('M685').value)).toBe(70);

    expect(aba.getCell('C5').dataValidation.formulae[0]).toBe(
      '"ALA SANTA CLARA,ALA SÃO FRANCISCO,ALA SANTO ANTONIO,MATERNIDADE,PEDIATRIA,CENTO OBSTETRICO,CENTRO CIRURGICO,UTI A,UTI B,UCI"',
    );
    expect(aba.getCell('D2').dataValidation.formulae[0]).toBe(
      '"Limpeza Terminal,Limpeza de Leito"',
    );
  });

  it('setor fora da lista da original entra na lista com cor própria', async () => {
    const aba = await abrir(
      await gerarXlsxTempos([{ ...base, setor: 'Alas' }], modelo, 'outubro2026'),
    );
    expect(aba.getCell('C2').dataValidation.formulae[0]).toMatch(/,UCI,Alas"$/);
    const regras = (
      aba as unknown as {
        conditionalFormattings: { ref: string; rules: { formulae: string[] }[] }[];
      }
    ).conditionalFormattings.find((cf) => cf.ref.startsWith('C2'));
    expect(regras?.rules.some((r) => r.formulae[0] === 'C2="Alas"')).toBe(true);
  });
});

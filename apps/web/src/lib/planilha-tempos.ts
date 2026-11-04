import type { LinhaTemposHigienizacao } from './tipos';

const PRIMEIRA_LINHA = 2;
const ULTIMA_LINHA_MODELO = 685;

const META_MINUTOS = 70;

const TIPO_LIMPEZA_PLANILHA: Record<string, string> = {
  LEITO: 'Limpeza de Leito',
  TERMINAL_PARCIAL: 'Limpeza Terminal',
  TERMINAL_COMPLETA: 'Limpeza Terminal',
};

const COR_ETIQUETA: Record<string, { fundo: string; texto: string }> = {
  'ALA SANTA CLARA': { fundo: 'FFE8EAED', texto: 'FF3C4043' },
  'ALA SÃO FRANCISCO': { fundo: 'FFFFCFC9', texto: 'FFB10202' },
  'ALA SANTO ANTONIO': { fundo: 'FFFFC8AA', texto: 'FF753800' },
  MATERNIDADE: { fundo: 'FFFFE5A0', texto: 'FF473821' },
  PEDIATRIA: { fundo: 'FFD4EDBC', texto: 'FF11734B' },
  'CENTO OBSTETRICO': { fundo: 'FFBFE1F6', texto: 'FF0A53A8' },
  'CENTRO CIRURGICO': { fundo: 'FFC6DBE1', texto: 'FF215A6C' },
  'UTI A': { fundo: 'FFE6CFF2', texto: 'FF5A3286' },
  'UTI B': { fundo: 'FF3D3D3D', texto: 'FFFFFFFF' },
  UCI: { fundo: 'FFB10202', texto: 'FFFFFFFF' },
  'Limpeza Terminal': { fundo: 'FFE6CFF2', texto: 'FF5A3286' },
  'Limpeza de Leito': { fundo: 'FFBFE1F6', texto: 'FF0A53A8' },
};

const SETORES_PLANILHA = [
  'ALA SANTA CLARA',
  'ALA SÃO FRANCISCO',
  'ALA SANTO ANTONIO',
  'MATERNIDADE',
  'PEDIATRIA',
  'CENTO OBSTETRICO',
  'CENTRO CIRURGICO',
  'UTI A',
  'UTI B',
  'UCI',
];

const CORES_EXTRAS = [
  { fundo: 'FFFCE4EC', texto: 'FF8E244D' },
  { fundo: 'FFE0F2F1', texto: 'FF00695C' },
  { fundo: 'FFFFF3E0', texto: 'FF8D4E00' },
  { fundo: 'FFEDE7F6', texto: 'FF4527A0' },
];

const LARGURA_SETOR = 22;
const LARGURA_TIPO = 19;

const FUSO = 'America/Sao_Paulo';

function minutoDoDia(iso: string | null): number | null {
  if (!iso) return null;
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: FUSO,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const h = Number(partes.find((p) => p.type === 'hour')?.value);
  const m = Number(partes.find((p) => p.type === 'minute')?.value);
  return h * 60 + m;
}

function serialData(aaaaMmDd: string): number {
  const [a, m, d] = aaaaMmDd.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

type LinhaCalculada = ReturnType<typeof calcularLinha>;

export function calcularLinha(l: LinhaTemposHigienizacao) {
  return {
    data: l.data,
    leito: l.leito,
    setor: l.setor,
    tipoLimpeza: l.tipo_limpeza ? (TIPO_LIMPEZA_PLANILHA[l.tipo_limpeza] ?? l.tipo_limpeza) : '',
    inicioHig: minutoDoDia(l.inicio_hig),
    terminoHig: minutoDoDia(l.termino_hig),
    inicioVest: minutoDoDia(l.inicio_vest),
    terminoVest: minutoDoDia(l.termino_vest),
    meta:
      l.meta_limpeza !== null && l.meta_vestir !== null
        ? l.meta_limpeza + l.meta_vestir
        : META_MINUTOS,
  };
}

function valorLeito(leito: string): string | number {
  return /^\d+$/.test(leito.trim()) ? Number(leito.trim()) : leito;
}

function resultados(l: LinhaCalculada) {
  const e = l.inicioHig ?? 0;
  const f = l.terminoHig ?? 0;
  const h = l.inicioVest ?? 0;
  const i = l.terminoVest ?? 0;
  const g = f - e;
  const j = i - h;
  const k = j + g;
  const ociosidade = h - e + k;
  const meta = l.meta;
  return {
    g: g / 1440,
    j: j / 1440,
    k: k / 1440,
    l: ociosidade / 1440,
    n: k <= meta ? 'Dentro da meta' : 'Fora da meta',
  };
}

export async function gerarXlsxTempos(
  linhas: LinhaTemposHigienizacao[],
  modelo: ArrayBuffer,
  nomeAba: string,
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(modelo);
  const aba = livro.worksheets[0];
  aba.name = nomeAba.slice(0, 31);

  aba.getColumn(3).width = LARGURA_SETOR;
  aba.getColumn(4).width = LARGURA_TIPO;

  const extras = [...new Set(linhas.map((l) => l.setor.trim()))].filter(
    (nome) => nome && !SETORES_PLANILHA.includes(nome.toUpperCase()),
  );
  const cores: Record<string, { fundo: string; texto: string }> = { ...COR_ETIQUETA };
  extras.forEach((nome, i) => (cores[nome] = CORES_EXTRAS[i % CORES_EXTRAS.length]));

  const calculadas = linhas.map(calcularLinha);
  const ultima = Math.max(ULTIMA_LINHA_MODELO, calculadas.length + PRIMEIRA_LINHA - 1);
  const modeloLinha = aba.getRow(ULTIMA_LINHA_MODELO);

  for (let r = PRIMEIRA_LINHA; r <= ultima; r++) {
    const linha = aba.getRow(r);
    if (r > ULTIMA_LINHA_MODELO) {
      for (let c = 1; c <= 14; c++) linha.getCell(c).style = { ...modeloLinha.getCell(c).style };
    }
    const l = calculadas[r - PRIMEIRA_LINHA];
    const hora = (min: number | null | undefined) => (min == null ? null : min / 1440);
    const res = l ? resultados(l) : { g: 0, j: 0, k: 0, l: 0, n: 'Dentro da meta' };

    linha.getCell(1).value = l ? serialData(l.data) : null;
    linha.getCell(2).value = l ? valorLeito(l.leito) : null;
    linha.getCell(3).value = l ? l.setor : null;
    linha.getCell(4).value = l ? l.tipoLimpeza : null;
    linha.getCell(5).value = hora(l?.inicioHig);
    linha.getCell(6).value = hora(l?.terminoHig);
    linha.getCell(7).value = { formula: `F${r}-E${r}`, result: res.g };
    linha.getCell(8).value = hora(l?.inicioVest);
    linha.getCell(9).value = hora(l?.terminoVest);
    linha.getCell(10).value = { formula: `I${r}-H${r}`, result: res.j };
    linha.getCell(11).value = { formula: `J${r}+G${r}`, result: res.k };
    linha.getCell(12).value = { formula: `H${r}-E${r}+K${r}`, result: res.l };
    linha.getCell(13).value = (l?.meta ?? META_MINUTOS) / 1440;
    linha.getCell(14).value = {
      formula: `IF(L${r}="","",IF(K${r}<=M${r},"Dentro da meta","Fora da meta"))`,
      result: res.n,
    };
  }

  const validacoes = (
    aba as unknown as {
      dataValidations: {
        model: Record<string, unknown>;
        add: (ref: string, v: import('exceljs').DataValidation) => void;
      };
    }
  ).dataValidations;
  validacoes.model = {};
  validacoes.add(`C${PRIMEIRA_LINHA}:C${ultima}`, {
    type: 'list',
    allowBlank: true,
    showErrorMessage: true,
    formulae: [`"${[...SETORES_PLANILHA, ...extras].join(',')}"`],
  });
  validacoes.add(`D${PRIMEIRA_LINHA}:D${ultima}`, {
    type: 'list',
    allowBlank: true,
    showErrorMessage: true,
    formulae: ['"Limpeza Terminal,Limpeza de Leito"'],
  });

  (aba as unknown as { conditionalFormattings: unknown[] }).conditionalFormattings = [];
  aba.addConditionalFormatting({
    ref: `N${PRIMEIRA_LINHA}:N${ultima}`,
    rules: [
      {
        type: 'expression',
        formulae: [`NOT(ISERROR(SEARCH("Fora da meta",N${PRIMEIRA_LINHA})))`],
        priority: 1,
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFF3333' } } },
      },
      {
        type: 'expression',
        formulae: [`NOT(ISERROR(SEARCH("Dentro da meta",N${PRIMEIRA_LINHA})))`],
        priority: 2,
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC5E0B3' } } },
      },
    ],
  });

  for (const letra of ['C', 'D']) {
    aba.addConditionalFormatting({
      ref: `${letra}${PRIMEIRA_LINHA}:${letra}${ultima}`,
      rules: Object.entries(cores).map(([texto, cor], i) => ({
        type: 'expression' as const,
        formulae: [`${letra}${PRIMEIRA_LINHA}="${texto}"`],
        priority: 10 + i,
        style: {
          fill: {
            type: 'pattern' as const,
            pattern: 'solid' as const,
            bgColor: { argb: cor.fundo },
          },
          font: { color: { argb: cor.texto } },
        },
      })),
    });
  }

  return (await livro.xlsx.writeBuffer()) as ArrayBuffer;
}

export function nomeArquivoTempos(de: string, ate: string): string {
  const fmt = (d: string) => d.split('-').reverse().join('-');
  return `Controle de tempo higienizacao ${fmt(de)} a ${fmt(ate)}.xlsx`;
}

export function nomeAbaTempos(de: string, ate: string): string {
  if (de.slice(0, 7) === ate.slice(0, 7)) {
    const [a, m] = de.split('-').map(Number);
    const mes = new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString('pt-BR', {
      month: 'long',
      timeZone: 'UTC',
    });
    return `${mes}${a}`;
  }
  return 'Tempos';
}

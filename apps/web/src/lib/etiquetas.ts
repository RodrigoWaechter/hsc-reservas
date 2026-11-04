import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Leito, Colaboradora } from './tipos';

const A4 = { largura: 595.28, altura: 841.89 };

interface Etiqueta {
  titulo: string;
  subtitulo: string;
  conteudoQr: string;
  codigo: string;
}

const ETIQUETA = {
  colunas: 2,
  linhas: 5,
  margem: 24,
  lacuna: 12,
  get altura() {
    return (A4.altura - this.margem * 2 - this.lacuna * (this.linhas - 1)) / this.linhas;
  },
  get largura() {
    return (A4.largura - this.margem * 2 - this.lacuna * (this.colunas - 1)) / this.colunas;
  },
};

async function pngQr(conteudo: string, lado: number): Promise<{ dados: Uint8Array; lado: number }> {
  const url = await QRCode.toDataURL(conteudo, { margin: 1, width: Math.round(lado * 4) });
  const base64 = url.replace(/^data:image\/png;base64,/, '');
  return { dados: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), lado };
}

async function desenharEtiqueta(
  pdf: PDFDocument,
  pagina: PDFPage,
  negrito: PDFFont,
  normal: PDFFont,
  etiqueta: Etiqueta,
  x: number,
  y: number,
  altura: number,
  largura: number,
  ladoQr: number,
): Promise<void> {
  pagina.drawRectangle({
    x,
    y,
    width: largura,
    height: altura,
    borderColor: rgb(0.1, 0.1, 0.1),
    borderWidth: 1,
  });

  const qr = await pngQr(etiqueta.conteudoQr, ladoQr);
  const imagem = await pdf.embedPng(qr.dados);
  const margemInterna = 10;
  pagina.drawImage(imagem, {
    x: x + margemInterna,
    y: y + (altura - qr.lado) / 2,
    width: qr.lado,
    height: qr.lado,
  });

  const textoX = x + margemInterna + qr.lado + margemInterna;
  const larguraTexto = largura - qr.lado - margemInterna * 3;
  let textoY = y + altura - 26;

  pagina.drawText(etiqueta.titulo, {
    x: textoX,
    y: textoY,
    size: etiqueta.titulo.length > 24 ? 10 : 14,
    font: negrito,
    maxWidth: larguraTexto,
  });
  textoY -= 14;
  pagina.drawText(etiqueta.subtitulo, {
    x: textoX,
    y: textoY,
    size: 9,
    font: normal,
    maxWidth: larguraTexto,
  });
  textoY -= 16;

  const codigo = etiqueta.codigo;
  const meia = Math.ceil(codigo.length / 2);
  pagina.drawText(codigo.slice(0, meia), {
    x: textoX,
    y: textoY,
    size: 8,
    font: normal,
    maxWidth: larguraTexto,
  });
  pagina.drawText(codigo.slice(meia), {
    x: textoX,
    y: textoY - 10,
    size: 8,
    font: normal,
    maxWidth: larguraTexto,
  });
}

export async function gerarPdfEtiquetasLeitos(titulo: string, leitos: Leito[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Etiquetas de leito — ${titulo}`);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);

  let pagina: PDFPage | null = null;
  let coluna = 0;
  let linha = 0;

  for (const leito of leitos) {
    if (coluna === 0 && linha === 0) {
      pagina = pdf.addPage([A4.largura, A4.altura]);
    }
    const x = ETIQUETA.margem + coluna * (ETIQUETA.largura + ETIQUETA.lacuna);
    const y =
      A4.altura -
      ETIQUETA.margem -
      (linha + 1) * ETIQUETA.altura -
      linha * ETIQUETA.lacuna;

    await desenharEtiqueta(
      pdf,
      pagina as PDFPage,
      negrito,
      normal,
      {
        titulo: `Leito ${leito.identificacao}`,
        subtitulo: leito.setor,
        conteudoQr: leito.qr_token ?? '',
        codigo: leito.qr_token ?? '',
      },
      x,
      y,
      ETIQUETA.altura,
      ETIQUETA.largura,
      86,
    );

    coluna += 1;
    if (coluna === ETIQUETA.colunas) {
      coluna = 0;
      linha += 1;
      if (linha === ETIQUETA.linhas) {
        linha = 0;
        coluna = 0;
        pagina = null;
      }
    }
  }

  return pdf.save();
}

const CRACHA = {
  largura: 268,
  altura: 380,
  porLinha: 2,
  margem: 20,
  lacuna: 20,
};

export async function gerarPdfCrachas(colaboradoras: Colaboradora[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Crachás de higienização');
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);

  let pagina: PDFPage | null = null;
  let indice = 0;

  for (const colaboradora of colaboradoras) {
    const posicaoNaLinha = indice % CRACHA.porLinha;
    if (pagina === null) {
      pagina = pdf.addPage([A4.largura, A4.altura]);
    }

    const x = CRACHA.margem + posicaoNaLinha * (CRACHA.largura + CRACHA.lacuna);
    const y = A4.altura - CRACHA.margem - CRACHA.altura;

    pagina.drawRectangle({
      x,
      y,
      width: CRACHA.largura,
      height: CRACHA.altura,
      borderColor: rgb(0.1, 0.1, 0.1),
      borderWidth: 1,
    });
    pagina.drawText('Hospital Santa Cruz', {
      x: x + 20,
      y: y + CRACHA.altura - 40,
      size: 14,
      font: negrito,
    });
    pagina.drawText(colaboradora.funcao === 'CAMAREIRA' ? 'Camareira' : 'Higienização', {
      x: x + 20,
      y: y + CRACHA.altura - 58,
      size: 10,
      font: normal,
    });

    const qr = await pngQr(colaboradora.qrToken, 130);
    const imagem = await pdf.embedPng(qr.dados);
    pagina.drawImage(imagem, {
      x: x + (CRACHA.largura - qr.lado) / 2,
      y: y + CRACHA.altura / 2 - qr.lado / 2,
      width: qr.lado,
      height: qr.lado,
    });

    pagina.drawText(colaboradora.nome, {
      x: x + 20,
      y: y + 60,
      size: 12,
      font: negrito,
      maxWidth: CRACHA.largura - 40,
    });
    const codigo = colaboradora.qrToken;
    const meia = Math.ceil(codigo.length / 2);
    pagina.drawText(codigo.slice(0, meia), {
      x: x + 20,
      y: y + 44,
      size: 7,
      font: normal,
    });
    pagina.drawText(codigo.slice(meia), {
      x: x + 20,
      y: y + 34,
      size: 7,
      font: normal,
    });

    indice += 1;
    if (posicaoNaLinha === CRACHA.porLinha - 1) {
      pagina = null;
    }
  }

  return pdf.save();
}

export function baixarPdf(conteudo: Uint8Array, nomeArquivo: string): void {
  const blob = new Blob([conteudo as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  URL.revokeObjectURL(url);
}

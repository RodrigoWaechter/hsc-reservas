import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { PDFDocument } from 'pdf-lib';
import { gerarPdfCrachas, gerarPdfEtiquetasLeitos } from '../src/lib/etiquetas';
import type { Leito, Colaboradora } from '../src/lib/tipos';

async function decodificarQr(conteudo: string): Promise<string | null> {
  const url = await QRCode.toDataURL(conteudo, { margin: 1, width: 240 });
  const png = PNG.sync.read(Buffer.from(url.replace(/^data:image\/png;base64,/, ''), 'base64'));
  return jsQR(png.data, png.width, png.height)?.data ?? null;
}

function leitoDe(indice: number): Leito {
  return {
    id: `00000000-0000-4000-8000-0000000000${String(indice).padStart(2, '0')}`,
    identificacao: `20${indice + 1}`,
    setor_id: '00000000-0000-4000-8000-000000000099',
    setor: 'Unidade de Terapia Intensiva',
    descricao_acomodacao: 'Enfermaria',
    codigo_mv: null,
    estado: 'SUJO',
    ativo: true,
    estado_atualizado_em: null,
    estado_atualizado_por_nome: null,
    estado_atualizado_por_colaboradora: null,
    reserva_id: null,
    reserva_paciente: null,
    reserva_atendimento: null,
    qr_token: `leito-qr-token-${indice}`,
  };
}

describe('Etiquetas QR (RF11)', () => {
  it('o QR code gerado decodifica de volta para o token do leito', async () => {
    const token = 'qr-teste-token-base64url_0123456789abcdef';
    expect(await decodificarQr(token)).toBe(token);
  });

  it('gera PDF de etiquetas com uma página para até 10 leitos', async () => {
    const pdf = await gerarPdfEtiquetasLeitos(
      'Unidade de Terapia Intensiva',
      Array.from({ length: 7 }, (_, i) => leitoDe(i)),
    );
    const carregado = await PDFDocument.load(pdf);
    expect(carregado.getPageCount()).toBe(1);
    expect(carregado.getTitle()).toBe('Etiquetas de leito — Unidade de Terapia Intensiva');
  });

  it('gera PDF de etiquetas com quebra de página a cada 10 leitos', async () => {
    const pdf = await gerarPdfEtiquetasLeitos(
      'Todos',
      Array.from({ length: 11 }, (_, i) => leitoDe(i)),
    );
    const carregado = await PDFDocument.load(pdf);
    expect(carregado.getPageCount()).toBe(2);
  });

  it('gera PDF com crachás das colaboradoras', async () => {
    const colaboradoras: Colaboradora[] = [
      {
        id: '00000000-0000-4000-8000-0000000000f1',
        nome: 'Maria da Higienização',
        matricula: 'H1234',
        qrToken: 'colaboradora-qr-token-exemplo-1234567890',
        ativo: true,
        criado_em: new Date().toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-0000000000f2',
        nome: 'Joana Silva',
        matricula: null,
        qrToken: 'colaboradora-qr-token-exemplo-0987654321',
        ativo: true,
        criado_em: new Date().toISOString(),
      },
    ];
    const pdf = await gerarPdfCrachas(colaboradoras);
    const carregado = await PDFDocument.load(pdf);
    expect(carregado.getPageCount()).toBe(1);
    expect(carregado.getTitle()).toBe('Crachás de higienização');
  });
});

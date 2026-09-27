// Gera os ícones do PWA (RNF05) com pngjs: quadrado arredondado + cruz branca.
// Uso: node scripts/pwa-icons.cjs
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const TEAL = [15, 118, 110]; // #0f766e

function dentroRetArredondado(x, y, size, raio) {
  if (x < raio && y < raio) return (x - raio) ** 2 + (y - raio) ** 2 <= raio ** 2;
  if (x >= size - raio && y < raio) return (x - (size - raio - 1)) ** 2 + (y - raio) ** 2 <= raio ** 2;
  if (x < raio && y >= size - raio) return (x - raio) ** 2 + (y - (size - raio - 1)) ** 2 <= raio ** 2;
  if (x >= size - raio && y >= size - raio)
    return (x - (size - raio - 1)) ** 2 + (y - (size - raio - 1)) ** 2 <= raio ** 2;
  return true;
}

function desenhar(size, opcoes) {
  const png = new PNG({ width: size, height: size });
  const { comCantos, escalaConteudo } = opcoes;
  const raio = comCantos ? Math.round(size * 0.18) : 0;
  const centro = size / 2;
  // Cruz: braço = 18% do lado; comprimento total = 62% * escalaConteudo
  const braco = Math.round(size * 0.18 * escalaConteudo);
  const comprimento = Math.round(size * 0.62 * escalaConteudo);
  const metade = Math.floor(comprimento / 2);
  const inicio = Math.round(centro - metade);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (size * y + x) << 2;
      const fundo = comCantos ? dentroRetArredondado(x, y, size, raio) : true;
      if (!fundo) {
        png.data[idx + 0] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 0;
        continue;
      }
      const naCruz =
        (x >= inicio && x < inicio + comprimento && Math.abs(y - centro) <= braco / 2) ||
        (y >= inicio && y < inicio + comprimento && Math.abs(x - centro) <= braco / 2);
      const [r, g, b] = naCruz ? [255, 255, 255] : TEAL;
      png.data[idx + 0] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

const destino = path.resolve(__dirname, '../apps/web/public');
fs.mkdirSync(destino, { recursive: true });
fs.writeFileSync(path.join(destino, 'pwa-192x192.png'), desenhar(192, { comCantos: true, escalaConteudo: 1 }));
fs.writeFileSync(path.join(destino, 'pwa-512x512.png'), desenhar(512, { comCantos: true, escalaConteudo: 1 }));
// Maskable: fundo cheio, conteúdo dentro da zona segura (~72%)
fs.writeFileSync(path.join(destino, 'maskable-192x192.png'), desenhar(192, { comCantos: false, escalaConteudo: 0.72 }));
fs.writeFileSync(path.join(destino, 'maskable-512x512.png'), desenhar(512, { comCantos: false, escalaConteudo: 0.72 }));
fs.writeFileSync(path.join(destino, 'apple-touch-icon.png'), desenhar(180, { comCantos: false, escalaConteudo: 1 }));
console.log('Ícones PWA gerados em apps/web/public');

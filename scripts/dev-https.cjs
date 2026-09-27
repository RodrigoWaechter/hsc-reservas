const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Sobe o dev com HTTPS para testar a câmera em celulares na rede (RNF04):
// usa certificados mkcert em .certs/ se existirem; senão, autoassinado (basic-ssl).
const raiz = path.resolve(__dirname, '..');
process.env.DEV_HTTPS = '1';

const cert = path.join(raiz, '.certs', 'dev.pem');
const chave = path.join(raiz, '.certs', 'dev-key.pem');
if (fs.existsSync(cert) && fs.existsSync(chave)) {
  process.env.DEV_HTTPS_CERT = cert;
  process.env.DEV_HTTPS_KEY = chave;
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npm, ['run', 'dev'], { stdio: 'inherit', env: process.env, shell: false });
child.on('exit', (codigo) => process.exit(codigo ?? 0));

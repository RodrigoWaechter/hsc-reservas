# Gera certificados locais com mkcert para testar a câmera em celulares (RNF04).
# Requisito: mkcert instalado (winget install FiloSottile.mkcert ou scoop install mkcert).
$ErrorActionPreference = 'Stop'

if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  Write-Host 'mkcert nao encontrado. Instale com:' -ForegroundColor Yellow
  Write-Host '  winget install FiloSottile.mkcert' -ForegroundColor Yellow
  Write-Host '  ou' -ForegroundColor Yellow
  Write-Host '  scoop install mkcert' -ForegroundColor Yellow
  exit 1
}

$pasta = Join-Path $PSScriptRoot '..\.certs'
New-Item -ItemType Directory -Force -Path $pasta | Out-Null
$cert = Join-Path $pasta 'dev.pem'
$chave = Join-Path $pasta 'dev-key.pem'

mkcert -install

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Tailscale' } |
  Select-Object -ExpandProperty IPAddress -Unique

mkcert -cert-file $cert -key-file $chave localhost 127.0.0.1 ::1 @ips

Write-Host ''
Write-Host 'Certificados gerados em .certs/ (fora do repositorio).' -ForegroundColor Green
Write-Host 'Agora rode: npm run dev:https'
Write-Host "No celular, abra https://$($ips | Select-Object -First 1):5173"

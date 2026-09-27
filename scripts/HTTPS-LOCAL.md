# HTTPS local para testar a leitura de QR em celulares (RNF04)

A câmera do navegador só funciona em contexto seguro (HTTPS) fora de `localhost`.
Este projeto oferece dois caminhos:

## 1. Autoassinado (zero configuração)

```
npm run dev:https
```

O Vite usa `@vitejs/plugin-basic-ssl` (certificado autoassinado). No celular,
acesse `https://<IP-do-PC>:5173` e aceite o aviso de certificado do navegador.

## 2. mkcert (certificado confiável, sem aviso)

Instale o mkcert (`winget install FiloSottile.mkcert` ou `scoop install mkcert`)
e rode:

```
scripts\https-local.ps1
```

O script gera `.certs/dev.pem` e `.certs/dev-key.pem` para `localhost` e o IP
da rede local (com raiz instalada como confiável no Windows) e depois basta
`npm run dev:https`, que detecta os certificados automaticamente.

`.certs/` está no `.gitignore` — nunca versionar certificados.

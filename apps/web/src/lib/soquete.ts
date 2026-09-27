import { io, type Socket } from 'socket.io-client';

let soquete: Socket | null = null;

export function conectarSoquete(token: string): void {
  desconectarSoquete();
  soquete = io('/', {
    path: '/socket.io',
    auth: { token },
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
}

export function atualizarToken(token: string): void {
  if (soquete) {
    soquete.auth = { token };
  }
}

export function desconectarSoquete(): void {
  if (soquete) {
    soquete.disconnect();
    soquete = null;
  }
}

export function obterSoquete(): Socket | null {
  return soquete;
}

export interface Atualizacao {
  tabela: string;
  op: 'INSERT' | 'UPDATE' | 'DELETE';
  id: string;
  setor?: string;
  leito?: string;
}

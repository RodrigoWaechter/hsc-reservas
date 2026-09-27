import { io, type Socket } from 'socket.io-client';

export interface Atualizacao {
  tabela: string;
  op: 'INSERT' | 'UPDATE' | 'DELETE';
  id: string;
  setor?: string;
  leito?: string;
}

type OuvinteAtualizacao = (payload: Atualizacao) => void;

let soquete: Socket | null = null;
const ouvintesAtualizacao = new Set<OuvinteAtualizacao>();
const ouvintesConexao = new Set<() => void>();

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
  soquete.on('atualizacao', (payload: Atualizacao) => {
    for (const ouvinte of ouvintesAtualizacao) {
      ouvinte(payload);
    }
  });
  soquete.on('connect', () => {
    for (const ouvinte of ouvintesConexao) {
      ouvinte();
    }
  });
}

export function atualizarToken(token: string): void {
  if (soquete) {
    soquete.auth = { token };
    // Reconexão com token vencido falha no handshake; com o token novo,
    // religa imediatamente se o soquete estiver desligado.
    if (soquete.disconnected) {
      soquete.connect();
    }
  }
}

export function desconectarSoquete(): void {
  if (soquete) {
    soquete.disconnect();
    soquete = null;
  }
}

export function ouvirAtualizacoes(ouvinte: OuvinteAtualizacao): () => void {
  ouvintesAtualizacao.add(ouvinte);
  return () => {
    ouvintesAtualizacao.delete(ouvinte);
  };
}

export function ouvirConexao(ouvinte: () => void): () => void {
  ouvintesConexao.add(ouvinte);
  return () => {
    ouvintesConexao.delete(ouvinte);
  };
}

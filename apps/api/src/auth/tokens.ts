import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Perfil } from '../lib/perfis';

export interface ConteudoToken {
  sub: string;
  typ: 'access' | 'refresh';
  trocar?: boolean;
  jti?: string;
}

export function expiracaoAcesso(): string {
  return process.env.JWT_EXPIRES_IN ?? '15m';
}

export function expiracaoRefresh(perfil: Perfil): string {
  if (perfil === 'HIGIENIZACAO') {
    return process.env.JWT_REFRESH_EXPIRES_IN_FILA ?? '30d';
  }
  return process.env.JWT_REFRESH_EXPIRES_IN ?? '7d';
}

export function emitirTokens(
  app: FastifyInstance,
  usuarioId: string,
  trocar: boolean,
  perfil: Perfil,
): { accessToken: string; refreshToken: string } {
  return {
    accessToken: app.jwt.sign({ sub: usuarioId, typ: 'access', trocar, jti: randomUUID() }, {
      expiresIn: expiracaoAcesso(),
    }),
    refreshToken: app.jwt.sign({ sub: usuarioId, typ: 'refresh', trocar, jti: randomUUID() }, {
      expiresIn: expiracaoRefresh(perfil),
    }),
  };
}

export function verificarToken(app: FastifyInstance, token: string): ConteudoToken | null {
  try {
    return app.jwt.verify(token) as ConteudoToken;
  } catch {
    return null;
  }
}

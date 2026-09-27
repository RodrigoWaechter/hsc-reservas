import type { FastifyReply, FastifyRequest } from 'fastify';
import { ErroApp } from '../lib/erros';
import type { Contexto } from '../lib/contexto';
import type { Perfil } from '../lib/perfis';
import type { ConteudoToken } from './tokens';

export interface UsuarioRequisicao {
  id: string;
  trocarSenha: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    usuario?: UsuarioRequisicao;
  }
}

interface ConfigRota {
  trocaPermitida?: boolean;
}

export async function exigirAutenticacao(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({
      codigo: 'NAO_AUTENTICADO',
      mensagem: 'Faça login para continuar',
    });
  }
  const token = req.user as ConteudoToken;
  if (token.typ !== 'access') {
    return reply.code(401).send({
      codigo: 'NAO_AUTENTICADO',
      mensagem: 'Token inválido',
    });
  }
  req.usuario = { id: token.sub, trocarSenha: token.trocar === true };
  const config = (req.routeOptions.config ?? {}) as ConfigRota;
  if (req.usuario.trocarSenha && !config.trocaPermitida) {
    return reply.code(403).send({
      codigo: 'TROCA_OBRIGATORIA',
      mensagem: 'Troque a senha antes de continuar (RF03)',
    });
  }
}

export function exigirPerfil(ctx: Contexto, ...perfis: Perfil[]): void {
  if (!perfis.includes(ctx.perfil)) {
    throw new ErroApp('PERFIL_SEM_PERMISSAO', 'Perfil sem permissão para esta operação', 403);
  }
}

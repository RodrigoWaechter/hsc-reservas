import type { FastifyInstance } from 'fastify';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { comContextoDoUsuario } from '../lib/contexto';
import { FILA_SQL, LISTA_LEITOS_SQL, LISTA_RESERVAS_SQL } from '../lib/consultas';

declare module 'socket.io' {
  interface SocketData {
    usuarioId?: string;
  }
}

function prepararSala(app: FastifyInstance, soquete: Socket): Promise<void> {
  const usuarioId = soquete.data.usuarioId;
  if (!usuarioId) {
    return Promise.reject(new Error('sem usuario'));
  }
  return comContextoDoUsuario(usuarioId, async (c, ctx) => {
    if (ctx.perfil === 'NIR' || ctx.perfil === 'ADMIN') {
      soquete.join('nir');
    }
    for (const setor of ctx.setores) {
      soquete.join(`setor:${setor}`);
    }
    if (
      ctx.perfil === 'CAMAREIRA' ||
      ctx.perfil === 'HIGIENIZACAO' ||
      ctx.perfil === 'GESTAO_HIGIENIZACAO'
    ) {
      soquete.join('fila');
    }
    if (ctx.perfil === 'GESTAO_MANUTENCAO' || ctx.perfil === 'OFICINA') {
      soquete.join('manutencao');
    }

    if (ctx.perfil === 'NIR' || ctx.perfil === 'ADMIN') {
      const reservas = await c.query(LISTA_RESERVAS_SQL);
      const leitos = await c.query(LISTA_LEITOS_SQL, [null]);
      soquete.emit('sync', { reservas: reservas.rows, leitos: leitos.rows });
    } else if (ctx.perfil === 'SETOR') {
      const reservas = await c.query(LISTA_RESERVAS_SQL);
      soquete.emit('sync', { reservas: reservas.rows });
    } else if (
      ctx.perfil === 'GESTAO_HIGIENIZACAO' ||
      ctx.perfil === 'GESTAO_MANUTENCAO' ||
      ctx.perfil === 'OFICINA'
    ) {
      soquete.emit('sync', {});
    } else {
      const fila = await c.query(FILA_SQL);
      soquete.emit('sync', { fila: fila.rows });
    }
  }).catch(() => {
    soquete.emit('erro', { codigo: 'SNAPSHOT_FALHOU', mensagem: 'Não foi possível sincronizar' });
  });
}

export function anexarSocketIo(app: FastifyInstance, httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: process.env.CORS_ORIGIN ?? true },
  });

  io.use((soquete, proximo) => {
    const token = (soquete.handshake.auth?.token as string | undefined) ?? '';
    try {
      const conteudo = app.jwt.verify(token) as { sub?: string; typ?: string };
      if (!conteudo.sub || conteudo.typ !== 'access') {
        throw new Error('token invalido');
      }
      soquete.data.usuarioId = conteudo.sub;
      proximo();
    } catch {
      proximo(new Error('Não autenticado'));
    }
  });

  io.on('connection', (soquete) => {
    void prepararSala(app, soquete);
  });

  return io;
}

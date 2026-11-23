import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import { interpretarErro } from './lib/erros';
import registrarRotasAuth from './auth/rotas';
import registrarRotasUsuarios from './usuarios/rotas';
import registrarRotasCadastros from './cadastros/rotas';
import registrarRotasLeitos from './leitos/rotas';
import registrarRotasReservas from './reservas/rotas';
import registrarRotasExecucoes from './execucoes/rotas';
import registrarRotasHistorico from './historico/rotas';
import registrarRotasRelatorios from './relatorios/rotas';
import registrarRotasDemandas from './demandas/rotas';
import registrarRotasTickets from './tickets/rotas';
import { dbPing } from './db/pool';

export async function buildApp(logger = true) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET não configurado no .env');
  }
  const app = Fastify({ logger });

  await app.register(cors, { origin: process.env.CORS_ORIGIN ?? true });
  await app.register(jwt, { secret: process.env.JWT_SECRET });

  app.get('/health', async () => {
    const db = await dbPing();
    return { status: db.ok ? 'ok' : 'degraded', db };
  });

  app.setNotFoundHandler((_req, reply) => {
    return reply.code(404).send({ codigo: 'ROTA_NAO_ENCONTRADA', mensagem: 'Rota não encontrada' });
  });

  app.setErrorHandler((erro, req, reply) => {
    if (erro instanceof ZodError) {
      const campos = erro.issues.map((i) => ({
        campo: i.path.join('.'),
        mensagem: i.message,
      }));
      return reply.code(400).send({
        codigo: 'VALIDACAO',
        mensagem: 'Dados inválidos',
        campos,
      });
    }
    const interpretado = interpretarErro(erro);
    if (interpretado) {
      return reply.code(interpretado.status).send({
        codigo: interpretado.codigo,
        mensagem: interpretado.message,
        campos: interpretado.campos,
      });
    }
    req.log.error(erro);
    return reply.code(500).send({ codigo: 'ERRO_INTERNO', mensagem: 'Erro interno' });
  });

  await app.register(registrarRotasAuth);
  await app.register(registrarRotasUsuarios);
  await app.register(registrarRotasCadastros);
  await app.register(registrarRotasLeitos);
  await app.register(registrarRotasReservas);
  await app.register(registrarRotasExecucoes);
  await app.register(registrarRotasHistorico);
  await app.register(registrarRotasRelatorios);
  await app.register(registrarRotasDemandas);
  await app.register(registrarRotasTickets);

  return app;
}

import Fastify from 'fastify';
import cors from '@fastify/cors';
import { dbPing, pool } from './db/pool';

const app = Fastify({ logger: true });

await app.register(cors, { origin: process.env.CORS_ORIGIN ?? true });

app.get('/health', async () => {
  const db = await dbPing();
  return { status: db.ok ? 'ok' : 'degraded', db };
});

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

await app.listen({ port, host });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    await pool.end();
  });
}

import '../env';
import { buildApp } from './app';
import { pool } from './db/pool';
import { anexarSocketIo } from './realtime/soquete';
import { iniciarOuvinteRealtime } from './realtime/ouvinte';

const app = await buildApp();

const io = anexarSocketIo(app, app.server);
const pararOuvinte = iniciarOuvinteRealtime(io);

const port = Number(process.env.PORT ?? 3100);
const host = process.env.HOST ?? '0.0.0.0';

await app.listen({ port, host });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    pararOuvinte();
    await app.close();
    io.close();
    await pool.end();
  });
}

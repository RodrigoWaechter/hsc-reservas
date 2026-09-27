const { spawn, spawnSync } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { config } = require('dotenv');
const { io } = require('socket.io-client');

config({ path: path.resolve(__dirname, '../.env') });

// Carga leve (M7/RNF02/RNF03): SESSOES clientes HTTP + WebSocket conectados
// ao mesmo tempo; valida que eventos chegam a todas as sessões em <= 5 s
// (RNF03) e que respostas comuns ficam com p95 < 1 s (RNF02).

const RAIZ = path.resolve(__dirname, '..');
const PORTA = Number(process.env.CARGA_PORTA ?? 3200);
// CARGA_URL_API aponta para uma API que já está de pé (ex.: compose do M8);
// nesse modo o script não recria banco nem sobe API própria — quem chama
// garante o banco migrado, com funções SQL e seeds (nir@hsc.local).
const URL_API = process.env.CARGA_URL_API ?? `http://localhost:${PORTA}`;
const SESSOES = Number(process.env.CARGA_SESSOES ?? 30);
const RODADAS_EVENTO = Number(process.env.CARGA_RODADAS_EVENTO ?? 3);
const META_EVENTO_MS = 5_000;
const META_RESPOSTA_MS = 1_000;
const SENHA = 'Troca1234';

function urlParaBanco(origem, nome) {
  const u = new URL(origem);
  u.pathname = `/${nome}`;
  return u.toString();
}

function esperarPorta(porta, tempoMaximoMs = 45_000) {
  const inicio = Date.now();
  return new Promise((resolver, rejeitar) => {
    const tentar = () => {
      const s = net.connect({ port: porta, host: '127.0.0.1' });
      s.on('connect', () => {
        s.destroy();
        resolver();
      });
      s.on('error', () => {
        s.destroy();
        if (Date.now() - inicio > tempoMaximoMs) {
          rejeitar(new Error(`API não subiu na porta ${porta}`));
        } else {
          setTimeout(tentar, 300);
        }
      });
    };
    tentar();
  });
}

async function jsonFetch(caminho, opcoes = {}) {
  const r = await fetch(`${URL_API}${caminho}`, opcoes);
  const texto = await r.text();
  if (!r.ok) throw new Error(`${caminho} falhou: ${r.status} ${texto}`);
  return texto ? JSON.parse(texto) : null;
}

const percentil = (valores, p) => {
  const v = [...valores].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(p * v.length))];
};

const ms = (n) => `${n.toFixed(0)} ms`;

async function main() {
  let api = null;
  let sockets = [];
  try {
    if (process.env.CARGA_URL_API) {
      console.log(`[carga] usando API externa em ${URL_API} (CARGA_URL_API)...`);
    } else {
      console.log(`[carga] recriando banco de E2E (hsc_reservas_e2e)...`);
      const preparo = spawnSync('node', ['db/scripts/e2e-db.cjs'], { cwd: RAIZ, stdio: 'inherit' });
      if (preparo.status !== 0) throw new Error('Falha ao preparar o banco de carga');

      api = spawn(
        process.execPath,
        [path.join(RAIZ, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'src/server.ts'],
        {
          cwd: path.join(RAIZ, 'apps', 'api'),
          env: {
            ...process.env,
            PORT: String(PORTA),
            DATABASE_URL_APP: urlParaBanco(process.env.DATABASE_URL_APP, 'hsc_reservas_e2e'),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );
      api.stdout.on('data', (d) => process.stdout.write(`[api] ${d}`));
      api.stderr.on('data', (d) => process.stderr.write(`[api] ${d}`));
      await esperarPorta(PORTA);
    }

    const sessao = await jsonFetch('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'nir@hsc.local', senha: SENHA }),
    });
    const cabecalhos = {
      authorization: `Bearer ${sessao.accessToken}`,
      'content-type': 'application/json',
    };
    const [setores, tipos, convenios] = await Promise.all([
      jsonFetch('/setores', { headers: cabecalhos }),
      jsonFetch('/tipos-leito', { headers: cabecalhos }),
      jsonFetch('/convenios', { headers: cabecalhos }),
    ]);
    const setorPa = setores.find((s) => s.nome === 'Pronto Atendimento');
    if (!setorPa) throw new Error('Setor Pronto Atendimento não encontrado');

    const criacaoReserva = (indice) =>
      jsonFetch('/reservas', {
        method: 'POST',
        headers: cabecalhos,
        body: JSON.stringify({
          atendimento: `9${Math.floor(Math.random() * 1e8)}${indice}`,
          nomePaciente: `Carga ${indice}`,
          dataNascimento: '1990-01-01',
          sexo: 'M',
          setorOrigemId: setorPa.id,
          tipoLeitoId: tipos[0].id,
          convenioId: convenios[0].id,
          medico: 'Dr. Carga',
        }),
      });

    // RNF03: sessões simultâneas no WebSocket (sala do NIR)
    console.log(`[carga] conectando ${SESSOES} sessões via WebSocket...`);
    for (let i = 0; i < SESSOES; i += 1) {
      const s = io(URL_API, { auth: { token: sessao.accessToken }, transports: ['websocket'] });
      sockets.push(s);
    }
    await Promise.all(
      sockets.map(
        (s, i) =>
          new Promise((resolver, rejeitar) => {
            const t = setTimeout(() => rejeitar(new Error(`socket ${i} não sincronizou`)), 20_000);
            s.on('sync', () => {
              clearTimeout(t);
              resolver();
            });
            s.on('connect_error', (e) => {
              clearTimeout(t);
              rejeitar(e);
            });
          }),
      ),
    );
    console.log(`[carga] ${SESSOES} sessões sincronizadas`);

    async function medirEvento(acao) {
      const t0 = performance.now();
      const chegadas = new Array(SESSOES).fill(null);
      const ouvintes = sockets.map((s, i) => {
        const h = (payload) => {
          if (payload?.tabela === 'reserva' && chegadas[i] === null) {
            chegadas[i] = performance.now() - t0;
          }
        };
        s.on('atualizacao', h);
        return [s, h];
      });
      const resultado = await acao();
      await new Promise((resolver) => {
        const inicio = Date.now();
        const intervalo = setInterval(() => {
          const completo = chegadas.every((t) => t !== null);
          if (completo || Date.now() - inicio > META_EVENTO_MS) {
            clearInterval(intervalo);
            resolver();
          }
        }, 40);
      });
      for (const [s, h] of ouvintes) s.off('atualizacao', h);
      const tempos = chegadas.filter((t) => t !== null);
      return {
        recebidos: tempos.length,
        de: SESSOES,
        max: tempos.length === SESSOES ? Math.max(...tempos) : META_EVENTO_MS + 1,
      };
    }

    // RNF03: 3 mudanças com salas cheias — INSERT, UPDATE (associação), INSERT
    const rodadas = [];
    for (let r = 0; r < RODADAS_EVENTO; r += 1) {
      rodadas.push({ evento: `criar reserva (${r + 1})`, ...(await medirEvento(() => criacaoReserva(r))) });
    }
    const leitos = await jsonFetch('/leitos', { headers: cabecalhos });
    const leitoLivre = leitos.find((l) => l.estado === 'SUJO' && !l.reserva_id);
    if (leitoLivre) {
      const alvo = await criacaoReserva(999);
      rodadas.push({
        evento: 'associar leito',
        ...(await medirEvento(async () => {
          await jsonFetch(`/reservas/${alvo.id}/leito`, {
            method: 'POST',
            headers: cabecalhos,
            body: JSON.stringify({ leitoId: leitoLivre.id, estadoConfirmado: 'SUJO' }),
          });
          return { id: alvo.id };
        })),
      });
    }

    // RNF02: latência das operações comuns
    const medidas = [];
    for (const caminho of ['/reservas', '/leitos', '/fila']) {
      const tempos = [];
      for (let rodada = 0; rodada < 3; rodada += 1) {
        const individuais = await Promise.all(
          Array.from({ length: SESSOES }, async () => {
            const t = performance.now();
            const r = await fetch(`${URL_API}${caminho}`, { headers: cabecalhos });
            await r.arrayBuffer();
            if (!r.ok) throw new Error(`GET ${caminho} falhou: ${r.status}`);
            return performance.now() - t;
          }),
        );
        tempos.push(...individuais);
      }
      medidas.push({
        rotina: `GET ${caminho}`,
        n: tempos.length,
        p50: percentil(tempos, 0.5),
        p95: percentil(tempos, 0.95),
        max: Math.max(...tempos),
      });
    }
    const temposPost = await Promise.all(
      Array.from({ length: SESSOES }, async (_, i) => {
        const t = performance.now();
        await criacaoReserva(1000 + i);
        return performance.now() - t;
      }),
    );
    medidas.push({
      rotina: 'POST /reservas',
      n: temposPost.length,
      p50: percentil(temposPost, 0.5),
      p95: percentil(temposPost, 0.95),
      max: Math.max(...temposPost),
    });

    console.table(rodadas.map((r) => ({ evento: r.evento, recebidos: `${r.recebidos}/${r.de}`, max: ms(r.max) })));
    console.table(medidas.map((m) => ({ rotina: m.rotina, n: m.n, p50: ms(m.p50), p95: ms(m.p95), max: ms(m.max) })));

    const violacoes = [];
    for (const r of rodadas) {
      if (r.max > META_EVENTO_MS || r.recebidos < r.de) {
        violacoes.push(`RNF03: evento "${r.evento}" chegou em ${ms(r.max)} em ${r.recebidos}/${r.de} sessões`);
      }
    }
    const p95Geral = percentil(medidas.flatMap((m) => new Array(m.n).fill(m.p95)), 0.95);
    for (const m of medidas) {
      if (m.p95 > META_RESPOSTA_MS) {
        violacoes.push(`RNF02: ${m.rotina} com p95 de ${ms(m.p95)}`);
      }
    }

    if (violacoes.length > 0) {
      console.error('[carga] VIOLAÇÕES:');
      for (const v of violacoes) console.error(`  - ${v}`);
      process.exitCode = 1;
    } else {
      console.log(`[carga] OK: RNF03 <= ${ms(META_EVENTO_MS)} e RNF02 p95 <= ${ms(META_RESPOSTA_MS)}`);
    }
  } finally {
    for (const s of sockets) s.disconnect();
    if (api) api.kill();
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});

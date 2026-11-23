import type { Server } from 'socket.io';
import type { PoolClient } from 'pg';
import { pool } from '../db/pool';

interface PayloadMudanca {
  tabela: string;
  op: string;
  id: string;
  setor?: string | null;
  leito?: string | null;
}

export function iniciarOuvinteRealtime(io: Server): () => void {
  let encerrado = false;
  let cliente: PoolClient | null = null;
  let reconectando = false;
  let tentativa = 0;

  function divulgar(payloadBruto: string): void {
    let payload: PayloadMudanca;
    try {
      payload = JSON.parse(payloadBruto) as PayloadMudanca;
    } catch {
      return;
    }
    const salas = ['nir', 'fila', 'manutencao'];
    if (payload.setor) {
      salas.push(`setor:${payload.setor}`);
    }
    for (const sala of salas) {
      io.to(sala).emit('atualizacao', payload);
    }
  }

  function liberar(): void {
    const atual = cliente;
    cliente = null;
    if (atual) {
      atual.removeAllListeners('notification');
      atual.removeAllListeners('error');
      atual.removeAllListeners('end');
      try {
        atual.release();
      } catch {
        // cliente já foi liberado pelo pool
      }
    }
  }

  function agendarReconexao(): void {
    if (encerrado || reconectando) return;
    reconectando = true;
    tentativa += 1;
    const espera = Math.min(1000 * 2 ** Math.min(tentativa, 4), 15000);
    setTimeout(() => {
      reconectando = false;
      void conectar();
    }, espera);
  }

  async function conectar(): Promise<void> {
    if (encerrado) return;
    try {
      const c = await pool.connect();
      if (encerrado) {
        c.release();
        return;
      }
      liberar();
      cliente = c;
      tentativa = 0;
      c.on('notification', (msg) => {
        if (msg.payload) divulgar(msg.payload);
      });
      c.on('error', () => {
        liberar();
        agendarReconexao();
      });
      c.on('end', () => {
        liberar();
        agendarReconexao();
      });
      await c.query('LISTEN hsc_realtime');
    } catch {
      agendarReconexao();
    }
  }

  void conectar();

  return () => {
    encerrado = true;
    liberar();
  };
}

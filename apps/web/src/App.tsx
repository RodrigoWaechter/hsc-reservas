import { useEffect, useState } from 'react';

interface Health {
  status: string;
  db: { ok: boolean; version?: string };
}

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then(setHealth)
      .catch(() => setErro('Falha ao chamar a API'));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>Sistema de Gestão de Reservas de Leito</h1>
      <p>Monorepo configurado — M0 concluído.</p>
      {erro && <p style={{ color: 'crimson' }}>{erro}</p>}
      {health && (
        <p>
          API: {health.status} — banco: {health.db.ok ? 'conectado' : 'indisponível'}
        </p>
      )}
    </main>
  );
}

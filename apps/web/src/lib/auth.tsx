import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch, configurarAuth } from './api';
import { conectarSoquete, desconectarSoquete } from './soquete';
import type { UsuarioLogado } from './tipos';

interface Sessao {
  usuario: UsuarioLogado;
  trocarSenha: boolean;
}

interface RespostaSessao {
  accessToken: string;
  refreshToken: string;
  trocarSenha: boolean;
  usuario: UsuarioLogado;
}

const CHAVE_REFRESH = 'hsc.refresh';

function guardarRefresh(token: string | null): void {
  if (token) {
    localStorage.setItem(CHAVE_REFRESH, token);
  } else {
    localStorage.removeItem(CHAVE_REFRESH);
  }
}

interface ContextoAuth {
  usuario: UsuarioLogado | null;
  trocarSenha: boolean;
  carregando: boolean;
  entrar(email: string, senha: string): Promise<Sessao>;
  trocarSenhaPropria(senhaAtual: string, novaSenha: string): Promise<void>;
  sair(): void;
  tokenAtual(): string | null;
}

const Contexto = createContext<ContextoAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const acesso = useRef<string | null>(null);

  const aplicarSessao = useCallback((r: RespostaSessao) => {
    acesso.current = r.accessToken;
    guardarRefresh(r.refreshToken);
    setSessao({ usuario: r.usuario, trocarSenha: r.trocarSenha });
  }, []);

  const sair = useCallback(() => {
    acesso.current = null;
    guardarRefresh(null);
    setSessao(null);
    desconectarSoquete();
  }, []);

  const renovar = useCallback(async (): Promise<boolean> => {
    const refresh = localStorage.getItem(CHAVE_REFRESH);
    if (!refresh) return false;
    try {
      const r = await apiFetch<RespostaSessao>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: refresh }),
      });
      aplicarSessao(r);
      conectarSoquete(r.accessToken);
      return true;
    } catch {
      sair();
      return false;
    }
  }, [aplicarSessao, sair]);

  useEffect(() => {
    configurarAuth(
      () => acesso.current,
      renovar,
      () => {
        sair();
        window.location.assign('/login?sessao=expirada');
      },
    );
    void renovar().finally(() => setCarregando(false));
  }, [renovar, sair]);

  const entrar = useCallback(async (email: string, senha: string): Promise<Sessao> => {
    const r = await apiFetch<RespostaSessao>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, senha }),
    });
    aplicarSessao(r);
    conectarSoquete(r.accessToken);
    return { usuario: r.usuario, trocarSenha: r.trocarSenha };
  }, [aplicarSessao]);

  const trocarSenhaPropria = useCallback(async (senhaAtual: string, novaSenha: string): Promise<void> => {
    const r = await apiFetch<RespostaSessao>('/auth/trocar-senha', {
      method: 'POST',
      body: JSON.stringify({ senhaAtual, novaSenha }),
    });
    aplicarSessao({ ...r, trocarSenha: false });
    conectarSoquete(r.accessToken);
  }, [aplicarSessao]);

  const valor = useMemo<ContextoAuth>(
    () => ({
      usuario: sessao?.usuario ?? null,
      trocarSenha: sessao?.trocarSenha ?? false,
      carregando,
      entrar,
      trocarSenhaPropria,
      sair,
      tokenAtual: () => acesso.current,
    }),
    [sessao, carregando, entrar, trocarSenhaPropria, sair],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAuth(): ContextoAuth {
  const valor = useContext(Contexto);
  if (!valor) {
    throw new Error('useAuth fora do AuthProvider');
  }
  return valor;
}

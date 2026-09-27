import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { test as base, type Page } from '@playwright/test';

export const expect = base.expect;
export const test = base.extend({
  // Restaura o estado determinístico do banco antes de cada cenário (dados
  // de um spec não vazam para o seguinte).
  resetBanco: [
    // eslint-disable-next-line no-empty-pattern -- fixtures auto exigem destructuring
    async ({}, use) => {
      const raiz = path.resolve(__dirname, '..');
      await promisify(execFile)(
        process.execPath,
        [path.join(raiz, 'db', 'scripts', 'e2e-db.cjs'), '--reset'],
        { cwd: raiz, windowsHide: true },
      );
      await use();
    },
    { auto: true },
  ],
});

export const SENHA = 'Troca1234';
export const ADMIN = 'admin@hsc.local';
export const NIR = 'nir@hsc.local';
export const SETOR_PA = 'setor-pa@hsc.local';
export const SETOR_ALAS = 'setor-alas@hsc.local';
export const CAMAREIRA = 'camareira@hsc.local';
export const CARRINHO = 'carrinho-01@hsc.local';

const URL_API = 'http://localhost:3200';

export async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

export interface SessaoApi {
  token: string;
}

export async function apiLogin(email: string): Promise<SessaoApi> {
  const r = await fetch(`${URL_API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, senha: SENHA }),
  });
  if (!r.ok) throw new Error(`Falha no login da API para ${email}: ${r.status}`);
  const j = (await r.json()) as { accessToken: string };
  return { token: j.accessToken };
}

export async function apiGet<T>(sessao: SessaoApi, caminho: string): Promise<T> {
  const r = await fetch(`${URL_API}${caminho}`, {
    headers: { authorization: `Bearer ${sessao.token}` },
  });
  if (!r.ok) throw new Error(`GET ${caminho} falhou: ${r.status}`);
  return (await r.json()) as T;
}

export async function apiPost(sessao: SessaoApi, caminho: string, corpo: unknown): Promise<Response> {
  return fetch(`${URL_API}${caminho}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sessao.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

export interface LeitoApi {
  id: string;
  identificacao: string;
  setor: string;
  estado: string;
  reserva_id: string | null;
}

export interface SetorApi {
  id: string;
  nome: string;
}

export async function leitoPorIdentificacao(
  sessao: SessaoApi,
  identificacao: string,
): Promise<LeitoApi> {
  const leitos = await apiGet<LeitoApi[]>(sessao, '/leitos');
  const alvo = leitos.find((l) => l.identificacao === identificacao);
  if (!alvo) throw new Error(`Leito ${identificacao} não encontrado`);
  return alvo;
}

export async function setorPorNome(sessao: SessaoApi, nome: string): Promise<SetorApi> {
  const setores = await apiGet<SetorApi[]>(sessao, '/setores');
  const alvo = setores.find((s) => s.nome === nome);
  if (!alvo) throw new Error(`Setor ${nome} não encontrado`);
  return alvo;
}

export async function criarReservaApi(
  sessao: SessaoApi,
  dados: {
    setorOrigemId: string;
    tipoLeitoId: string;
    convenioId: string;
    atendimento?: string;
    nomePaciente?: string;
  },
): Promise<{ id: string }> {
  const r = await apiPost(sessao, '/reservas', {
    atendimento: dados.atendimento ?? `9${Math.floor(Math.random() * 1e8)}`,
    nomePaciente: dados.nomePaciente ?? 'Paciente E2E',
    dataNascimento: '1985-03-15',
    sexo: 'M',
    setorOrigemId: dados.setorOrigemId,
    tipoLeitoId: dados.tipoLeitoId,
    convenioId: dados.convenioId,
    medico: 'Dr. E2E',
  });
  if (!r.ok) throw new Error(`Criar reserva falhou: ${r.status} — ${await r.text()}`);
  return (await r.json()) as { id: string };
}

export async function dadosBase(sessao: SessaoApi): Promise<{
  setorPa: SetorApi;
  setorAlas: SetorApi;
  tipoCrm: SetorApi;
  convenioSus: SetorApi;
}> {
  const tipos = await apiGet<SetorApi[]>(sessao, '/tipos-leito');
  const convenios = await apiGet<SetorApi[]>(sessao, '/convenios');
  return {
    setorPa: await setorPorNome(sessao, 'Pronto Atendimento'),
    setorAlas: await setorPorNome(sessao, 'Alas'),
    tipoCrm: tipos[0],
    convenioSus: convenios[0],
  };
}

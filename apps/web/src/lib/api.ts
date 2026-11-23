export interface CampoErro {
  campo: string;
  mensagem: string;
}

export class ErroApi extends Error {
  readonly codigo: string;
  readonly status: number;
  readonly campos?: CampoErro[];

  constructor(codigo: string, mensagem: string, status: number, campos?: CampoErro[]) {
    super(mensagem);
    this.name = 'ErroApi';
    this.codigo = codigo;
    this.status = status;
    this.campos = campos;
  }

  get mensagem(): string {
    return this.message;
  }
}

type ObterToken = () => string | null;
type RenovarSessao = () => Promise<boolean>;
type AoExpirar = () => void;

let obterToken: ObterToken = () => null;
let renovarSessao: RenovarSessao = async () => false;
let aoExpirar: AoExpirar = () => {};

export function configurarAuth(obter: ObterToken, renovar: RenovarSessao, expirar: AoExpirar): void {
  obterToken = obter;
  renovarSessao = renovar;
  aoExpirar = expirar;
}

export async function apiFetch<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ErroApi('SEM_CONEXAO', 'Sem conexão com o servidor. Dados não são lidos ou alterados offline (RNF06).', 0);
  }

  const cabecalhos = new Headers(opcoes.headers);
  if (opcoes.body) {
    cabecalhos.set('Content-Type', 'application/json');
  }
  const token = obterToken();
  if (token) {
    cabecalhos.set('Authorization', `Bearer ${token}`);
  }

  const resposta = await fetch(`/api${caminho}`, { ...opcoes, headers: cabecalhos });

  if (resposta.status === 204) {
    return undefined as T;
  }

  const corpo = (await resposta.json().catch(() => null)) as
    | { codigo?: string; mensagem?: string; campos?: CampoErro[] }
    | null;

  if (!resposta.ok) {
    const codigo = corpo?.codigo ?? 'ERRO_INTERNO';
    if (resposta.status === 401 && token && codigo !== 'CREDENCIAIS_INVALIDAS') {
      const renovou = await renovarSessao();
      if (renovou) {
        return apiFetch<T>(caminho, opcoes);
      }
      aoExpirar();
    }
    throw new ErroApi(codigo, corpo?.mensagem ?? 'Erro inesperado', resposta.status, corpo?.campos);
  }

  return corpo as T;
}

export function caminhoApi(caminho: string): string {
  return `/api${caminho}`;
}

/** Baixa um arquivo autenticado (ex.: foto de ticket) como Blob. */
export async function apiBlob(caminho: string): Promise<Blob> {
  const token = obterToken();
  const resposta = await fetch(`/api${caminho}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (resposta.status === 401 && token && (await renovarSessao())) {
    return apiBlob(caminho);
  }
  if (!resposta.ok) {
    throw new ErroApi('ERRO_ARQUIVO', 'Não foi possível baixar o arquivo.', resposta.status);
  }
  return resposta.blob();
}

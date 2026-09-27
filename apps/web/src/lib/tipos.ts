export type Perfil = 'ADMIN' | 'NIR' | 'SETOR' | 'CAMAREIRA' | 'HIGIENIZACAO';

export interface UsuarioLogado {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  setores: string[];
}

export interface Setor {
  id: string;
  nome: string;
  ramal: string | null;
  solicitante: boolean;
  ativo: boolean;
}

export interface TipoLeito {
  id: string;
  descricao: string;
  ativo: boolean;
}

export interface Convenio {
  id: string;
  descricao: string;
  ativo: boolean;
}

export interface Leito {
  id: string;
  identificacao: string;
  setor_id: string;
  setor: string;
  descricao_acomodacao: string | null;
  codigo_mv: string | null;
  estado: string;
  ativo: boolean;
  estado_atualizado_em: string | null;
  estado_atualizado_por_nome: string | null;
  estado_atualizado_por_colaboradora: string | null;
  reserva_id: string | null;
  reserva_paciente: string | null;
  reserva_atendimento: string | null;
  qr_token?: string;
}

export interface Colaboradora {
  id: string;
  nome: string;
  matricula: string | null;
  qrToken: string;
  ativo: boolean;
  criado_em: string;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  trocar_senha: boolean;
  criado_em: string;
  setores: string[];
}

export const PERFIS: { valor: Perfil; rotulo: string }[] = [
  { valor: 'ADMIN', rotulo: 'Administrador' },
  { valor: 'NIR', rotulo: 'NIR' },
  { valor: 'SETOR', rotulo: 'Setor' },
  { valor: 'CAMAREIRA', rotulo: 'Camareira' },
  { valor: 'HIGIENIZACAO', rotulo: 'Higienização (carrinho)' },
];

export const ESTADOS_LEITO: Record<string, string> = {
  SUJO: 'Sujo',
  EM_LIMPEZA: 'Em limpeza',
  LIMPO: 'Limpo',
  EM_ARRUMACAO: 'Em arrumação',
  PRONTO: 'Pronto',
};

export const TIPOS_LIMPEZA: Record<string, string> = {
  LEITO: 'Limpeza de leito',
  TERMINAL_PARCIAL: 'Terminal parcial',
  TERMINAL_COMPLETA: 'Terminal completa',
};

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

export type EstadoReserva = 'SEM_LEITO' | 'LEITO_DEFINIDO' | 'ATENDIDA' | 'CANCELADA';

export interface Reserva {
  id: string;
  criado_em: string;
  atendimento: string;
  nome_paciente: string;
  data_nascimento: string;
  sexo: 'M' | 'F';
  setor_origem_id: string;
  setor_origem: string;
  tipo_leito_id: string;
  tipo_leito: string;
  convenio_id: string;
  convenio: string;
  medico: string;
  isolamento: string | null;
  observacao: string | null;
  prioridade: number | null;
  estado: EstadoReserva;
  leito_id: string | null;
  leito: string | null;
  criado_por: string;
  criado_por_nome: string | null;
  leito_associado_em: string | null;
  atendida_em: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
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

export const ESTADOS_RESERVA: Record<EstadoReserva, string> = {
  SEM_LEITO: 'Sem leito',
  LEITO_DEFINIDO: 'Leito definido',
  ATENDIDA: 'Atendida',
  CANCELADA: 'Cancelada',
};

export const ROTULO_PRIORIDADE: Record<number, string> = {
  1: 'Prioridade 1',
  2: 'Prioridade 2',
  3: 'Prioridade 3',
};

export interface ItemFila {
  leito_id: string;
  leito: string;
  leito_token: string;
  setor_id: string;
  setor: string;
  estado: 'SUJO' | 'LIMPO';
  reserva_id: string | null;
  atendimento: string | null;
  nome_paciente: string | null;
  prioridade: number | null;
  isolamento: string | null;
  tipo_leito: string | null;
}

export interface ExecucaoAberta {
  id: string;
  leito_id: string;
  leito: string;
  leitoToken: string;
  reserva_id: string | null;
  atendimento: string | null;
  nome_paciente: string | null;
  etapa: 'LIMPEZA' | 'VESTIR';
  tipo_limpeza: string | null;
  inicio_em: string;
  fim_em: string | null;
  inicio_por: string;
  inicio_por_nome: string | null;
  inicio_colaborador_id: string | null;
  colaboradora: string | null;
  entrada_manual: boolean;
}

export interface ResultadoExecucao {
  leito_id: string;
  identificacao: string;
  reserva_id: string | null;
  pedir_confirmacao?: boolean;
  mensagem?: string;
}

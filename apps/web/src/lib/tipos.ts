export type Perfil =
  | 'ADMIN'
  | 'NIR'
  | 'SETOR'
  | 'CAMAREIRA'
  | 'HIGIENIZACAO'
  | 'GESTAO_HIGIENIZACAO'
  | 'GESTAO_MANUTENCAO'
  | 'OFICINA';

export type FuncaoColaboradora = 'HIGIENIZACAO' | 'CAMAREIRA';

export const FUNCOES_COLABORADORA: Record<FuncaoColaboradora, string> = {
  HIGIENIZACAO: 'Higienização',
  CAMAREIRA: 'Camareira',
};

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
  funcao: FuncaoColaboradora;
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
  oficina_id: string | null;
}

export type EstadoReserva = 'SEM_LEITO' | 'LEITO_DEFINIDO' | 'ATENDIDA' | 'CANCELADA';

export interface Reserva {
  id: string;
  criado_em: string;
  // Origem Externo: o NIR pode não conhecer os dados do pedido (RF15),
  // então os campos abaixo podem ficar nulos.
  atendimento: string | null;
  nome_paciente: string | null;
  data_nascimento: string | null;
  sexo: 'M' | 'F' | null;
  setor_origem_id: string;
  setor_origem: string;
  tipo_leito_id: string | null;
  tipo_leito: string | null;
  convenio_id: string | null;
  convenio: string | null;
  medico: string | null;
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
  { valor: 'GESTAO_HIGIENIZACAO', rotulo: 'Gestão da higienização' },
  { valor: 'GESTAO_MANUTENCAO', rotulo: 'Gestão da manutenção' },
  { valor: 'OFICINA', rotulo: 'Oficina (manutenção)' },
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

export interface SituacaoLeito {
  leito_id: string;
  leito: string;
  setor_id: string;
  setor: string;
  descricao_acomodacao: string | null;
  estado: 'SUJO' | 'EM_LIMPEZA' | 'LIMPO' | 'EM_ARRUMACAO' | 'PRONTO';
  estado_atualizado_em: string | null;
  reserva_id: string | null;
  prioridade: number | null;
  isolamento: string | null;
  reserva_observacao: string | null;
  tipo_leito: string | null;
  convenio: string | null;
  origem: string | null;
  etapa_aberta: 'LIMPEZA' | 'VESTIR' | null;
  etapa_inicio_em: string | null;
  etapa_responsavel: string | null;
  etapa_meta_minutos: number | null;
  ultima_limpeza_tipo: string | null;
  manutencao_pendente: boolean;
  nao_conformes_pendentes: number;
  demanda_id: string | null;
  demanda_em: string | null;
  demanda_carrinho: string | null;
  demanda_carrinho_id: string | null;
  demanda_camareira: string | null;
  demanda_camareira_id: string | null;
}

export interface Carrinho {
  id: string;
  nome: string;
}

export interface DemandaCarrinho {
  id: string;
  criado_em: string;
  leito_id: string;
  leito: string;
  setor: string;
  descricao_acomodacao: string | null;
  prioridade: number | null;
  isolamento: string | null;
  reserva_observacao: string | null;
  designada_por: string | null;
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
  meta_minutos: number | null;
}

export interface ResultadoExecucao {
  leito_id: string;
  identificacao: string;
  reserva_id: string | null;
  pedir_confirmacao?: boolean;
  mensagem?: string;
  nao_conformes?: number;
  manutencao?: number;
  /** Tickets abertos pelos itens marcados "Manutenção" no checklist. */
  tickets?: { ordem: number; id: string; numero: number }[];
}

export interface ItemChecklist {
  ordem: number;
  grupo: string;
  descricao: string;
}

export interface ChecklistVestir {
  leito: string;
  modelo: 'LEITO' | 'TERMINAL';
  codigo_documento: string;
  itens: ItemChecklist[];
}

export interface RespostaChecklist {
  ordem: number;
  conforme: boolean | null;
  manutencao: boolean;
  observacao: string;
}

export interface LinhaTemposHigienizacao {
  data: string;
  leito: string;
  setor: string;
  tipo_limpeza: string | null;
  inicio_hig: string | null;
  termino_hig: string | null;
  inicio_vest: string | null;
  termino_vest: string | null;
  meta_limpeza: number | null;
  meta_vestir: number | null;
}

export interface HistoricoReserva {
  id: string;
  acao: string;
  estado_anterior: string | null;
  estado_novo: string | null;
  dados_alterados: Record<string, unknown> | null;
  motivo: string | null;
  usuario_id: string | null;
  colaborador_id: string | null;
  ocorrido_em: string;
}

export interface ExecucaoReserva {
  id: string;
  etapa: 'LIMPEZA' | 'VESTIR';
  tipo_limpeza: string | null;
  inicio_em: string | null;
  fim_em: string | null;
  entrada_manual: boolean;
  leito: string;
  inicio_por_nome: string | null;
  fim_por_nome: string | null;
  colaboradora: string | null;
}

export interface ReservaDetalhe {
  reserva: Reserva;
  execucoes: ExecucaoReserva[];
  historico: HistoricoReserva[];
}

export interface HistoricoAdmin {
  id: string;
  acao: string;
  entidade_id: string;
  dados_alterados: Record<string, unknown> | null;
  motivo: string | null;
  ocorrido_em: string;
  usuario: string | null;
  colaboradora: string | null;
}

export const ROTULOS_ACAO_ADMIN: Record<string, string> = {
  SETOR_SALVO: 'Setor salvo',
  USUARIO_SALVO: 'Usuário salvo',
  SENHA_REDEFINIDA: 'Senha redefinida (RF03)',
  SENHA_ALTERADA: 'Senha alterada (RF04)',
  COLABORADORA_SALVA: 'Colaboradora salva',
  META_TEMPO_SALVA: 'Meta de tempo alterada',
  TIPO_LEITO_SALVO: 'Tipo de leito salvo',
  CONVENIO_SALVO: 'Convênio salvo',
  LEITO_SALVO: 'Leito salvo',
  QR_REEMITIDO: 'QR reemitido (RF12)',
};

export interface MetaTempo {
  tipo_limpeza: 'LEITO' | 'TERMINAL_PARCIAL' | 'TERMINAL_COMPLETA';
  minutos_limpeza: number | null;
  minutos_vestir: number | null;
  atualizado_em: string | null;
  atualizado_por_nome: string | null;
}

export interface ChecklistPreenchido {
  id: string;
  preenchido_em: string;
  leito: string;
  setor: string;
  modelo: 'LEITO' | 'TERMINAL';
  codigo_documento: string;
  observacao: string | null;
  camareira: string | null;
  nao_conformes: number;
  manutencao: number;
}

export interface RespostaChecklistPreenchido {
  ordem: number;
  grupo: string;
  descricao: string;
  conforme: boolean | null;
  manutencao: boolean;
  observacao: string | null;
}

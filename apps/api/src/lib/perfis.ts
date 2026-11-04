export const PERFIS = [
  'SETOR',
  'NIR',
  'CAMAREIRA',
  'HIGIENIZACAO',
  'GESTAO_HIGIENIZACAO',
  'ADMIN',
] as const;

export type Perfil = (typeof PERFIS)[number];

export const PERFIS_COM_DADOS_DE_PACIENTE = PERFIS.filter((p) => p !== 'GESTAO_HIGIENIZACAO');

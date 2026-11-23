export const PERFIS = [
  'SETOR',
  'NIR',
  'CAMAREIRA',
  'HIGIENIZACAO',
  'GESTAO_HIGIENIZACAO',
  'GESTAO_MANUTENCAO',
  'OFICINA',
  'ADMIN',
] as const;

export type Perfil = (typeof PERFIS)[number];

/** Perfis que veem nome de paciente; gestões e oficinas não. */
export const PERFIS_COM_DADOS_DE_PACIENTE: Perfil[] = [
  'SETOR',
  'NIR',
  'CAMAREIRA',
  'HIGIENIZACAO',
  'ADMIN',
];

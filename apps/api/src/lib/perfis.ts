export const PERFIS = ['SETOR', 'NIR', 'CAMAREIRA', 'HIGIENIZACAO', 'ADMIN'] as const;

export type Perfil = (typeof PERFIS)[number];

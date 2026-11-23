const STATUS_POR_CODIGO: Record<string, number> = {
  CAMPO_OBRIGATORIO: 400,
  CAMPO_INVALIDO: 400,
  MOTIVO_OBRIGATORIO: 400,
  ESTADO_CONFIRMADO_OBRIGATORIO: 400,
  ESTADO_CONFIRMADO_INVALIDO: 400,
  ESTADO_INVALIDO: 400,
  ESTADO_IGUAL: 400,
  TIPO_LIMPEZA_OBRIGATORIO: 400,
  ETAPA_FORA_DE_ORDEM: 400,
  ETAPA_EM_ANDAMENTO: 409,
  ETAPA_JA_FINALIZADA: 409,
  QR_INVALIDO: 400,
  COLABORADORA_INATIVA: 400,
  LEITO_NAO_LIMPO: 409,
  LEITO_INATIVO: 409,
  USUARIO_SETORES_OBRIGATORIO: 400,
  SENHA_PROVISORIA_OBRIGATORIA: 400,
  RESERVA_SEM_LEITO: 409,
  LEITO_IGUAL: 400,
  RESERVA_ABERTA_EXISTENTE: 409,
  CONTEXTO_AUSENTE: 401,
  CREDENCIAIS_INVALIDAS: 401,
  USUARIO_INATIVO: 401,
  NAO_AUTENTICADO: 401,
  TOKEN_INVALIDO: 401,
  TROCA_OBRIGATORIA: 403,
  PERFIL_SEM_PERMISSAO: 403,
  SEM_PERMISSAO_SETOR: 403,
  RESERVA_NAO_ENCONTRADA: 404,
  LEITO_NAO_ENCONTRADO: 404,
  USUARIO_NAO_ENCONTRADO: 404,
  SETOR_NAO_ENCONTRADO: 404,
  COLABORADORA_NAO_ENCONTRADA: 404,
  EXECUCAO_NAO_ENCONTRADA: 404,
  TIPO_LEITO_NAO_ENCONTRADO: 404,
  CONVENIO_NAO_ENCONTRADO: 404,
  LEITO_COM_RESERVA_ABERTA: 409,
  RESERVA_ENCERRADA: 409,
  RESERVA_JA_ENCERRADA: 409,
  RESERVA_JA_COM_LEITO: 409,
  EMAIL_EM_USO: 409,
  SETOR_DUPLICADO: 409,
  LEITO_DUPLICADO: 409,
  TIPO_LEITO_DUPLICADO: 409,
  CONVENIO_DUPLICADO: 409,
  OPERADORA_DIFERENTE: 409,
  CRACHA_OUTRA_FUNCAO: 400,
  META_INVALIDA: 400,
  CHECKLIST_OBRIGATORIO: 400,
  CHECKLIST_INCOMPLETO: 400,
  LEITO_NAO_SUJO: 409,
  CARRINHO_INVALIDO: 400,
  DEMANDA_DE_OUTRA: 409,
  DEMANDA_ENCERRADA: 409,
  DEMANDA_NAO_ENCONTRADA: 404,
  TICKET_NAO_ENCONTRADO: 404,
  TICKET_ESTADO_INVALIDO: 409,
  TICKET_DE_OUTRA_OFICINA: 403,
  OFICINA_NAO_ENCONTRADA: 404,
  OFICINA_OBRIGATORIA: 400,
  RESPONSAVEL_OBRIGATORIO: 400,
  RESPONSAVEL_INVALIDO: 400,
  COLABORADOR_NAO_ENCONTRADO: 404,
  FOTO_INVALIDA: 400,
  FOTOS_DEMAIS: 400,
  FOTO_NAO_ENCONTRADA: 404,
};

const PADRAO_CODIGO = /^([A-Z][A-Z0-9_]+): ?([\s\S]+)$/;

export class ErroApp extends Error {
  readonly codigo: string;
  readonly status: number;
  readonly campos?: Record<string, unknown>;

  constructor(codigo: string, mensagem: string, status = 400, campos?: Record<string, unknown>) {
    super(mensagem);
    this.name = 'ErroApp';
    this.codigo = codigo;
    this.status = status;
    this.campos = campos;
  }
}

export function interpretarErro(erro: unknown): ErroApp | null {
  if (erro instanceof ErroApp) {
    return erro;
  }
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  const achado = PADRAO_CODIGO.exec(mensagem);
  if (achado && achado[1] && achado[2]) {
    const codigo = achado[1];
    return new ErroApp(codigo, achado[2], STATUS_POR_CODIGO[codigo] ?? 500);
  }
  if (typeof erro === 'object' && erro !== null && 'code' in erro) {
    const codigoPg = (erro as { code?: string }).code;
    if (codigoPg === '23505') {
      return new ErroApp('REGISTRO_DUPLICADO', 'Registro duplicado', 409);
    }
  }
  return null;
}

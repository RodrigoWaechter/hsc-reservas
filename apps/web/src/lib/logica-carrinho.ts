import type { ExecucaoAberta } from './tipos';

export type AcaoCarrinho =
  | { tipo: 'iniciar' }
  | { tipo: 'finalizar'; execucaoId: string }
  | { tipo: 'aguardar'; mensagem: string }
  | { tipo: 'outro_operador'; mensagem: string };

/**
 * Decide o que o carrinho faz com o leito recém-lido, a partir da execução
 * aberta no leito e do crachá da sessão (RN11, RF33/RF34).
 */
export function resolverAcaoCarrinho(
  execucaoAberta: ExecucaoAberta | null,
  crachaId: string,
): AcaoCarrinho {
  if (!execucaoAberta) return { tipo: 'iniciar' };
  if (execucaoAberta.etapa === 'VESTIR') {
    return {
      tipo: 'aguardar',
      mensagem: 'Vestir em andamento pela camareira — aguarde o fim da arrumação.',
    };
  }
  if (execucaoAberta.inicio_colaborador_id !== crachaId) {
    return {
      tipo: 'outro_operador',
      mensagem: `Limpeza em andamento por ${execucaoAberta.colaboradora ?? 'outra colaboradora'}; o fim deve ser registrado por quem iniciou (RN11).`,
    };
  }
  return { tipo: 'finalizar', execucaoId: execucaoAberta.id };
}

export function normalizarCodigo(texto: string): string {
  return texto.trim().toUpperCase().replace(/\s+/g, '');
}

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, Keyboard, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch, ErroApi } from '@/lib/api';
import { useColaboradoras, useExecucoesAbertas } from '@/lib/dados';
import { LeitorQr } from '@/componentes/leitor-qr';
import { normalizarCodigo, resolverAcaoCarrinho } from '@/lib/logica-carrinho';
import { tocarBip, tocarErro, tocarSucesso } from '@/lib/som';
import { TIPOS_LIMPEZA, type ResultadoExecucao } from '@/lib/tipos';

interface Cracha {
  id: string;
  nome: string;
  qrToken: string;
}

type TipoLimpeza = 'LEITO' | 'TERMINAL_PARCIAL' | 'TERMINAL_COMPLETA';

type Painel =
  | { tipo: 'nenhum' }
  | { tipo: 'sucesso'; titulo: string; detalhe: string; chave: number }
  | { tipo: 'erro'; mensagem: string; chave: number };

const CHAVE_CRACHA = 'hsc.carrinho.cracha';

function lerCracha(): Cracha | null {
  try {
    const bruto = sessionStorage.getItem(CHAVE_CRACHA);
    return bruto ? (JSON.parse(bruto) as Cracha) : null;
  } catch {
    return null;
  }
}

function guardarCracha(cracha: Cracha | null): void {
  try {
    if (cracha) sessionStorage.setItem(CHAVE_CRACHA, JSON.stringify(cracha));
    else sessionStorage.removeItem(CHAVE_CRACHA);
  } catch {
    // sem armazenamento de sessão; crachá fica só em memória
  }
}

function mensagemDeErro(excecao: unknown): string {
  return excecao instanceof ErroApi ? excecao.mensagem : 'Falha de comunicação. Tente de novo (RF40).';
}

export function PaginaCarrinho(): ReactNode {
  const client = useQueryClient();
  const consultaColaboradoras = useColaboradoras();
  const consultaExecucoes = useExecucoesAbertas();

  const [cracha, setCracha] = useState<Cracha | null>(lerCracha);
  const [painel, setPainel] = useState<Painel>({ tipo: 'nenhum' });
  const [confirmarLeito, setConfirmarLeito] = useState<{ leitoRef: string; mensagem: string } | null>(null);
  const [fimPendente, setFimPendente] = useState<{ leitoRef: string; identificacao: string } | null>(null);
  const [manualAberto, setManualAberto] = useState(false);
  const [manualRef, setManualRef] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (painel.tipo !== 'sucesso') return;
    const id = setTimeout(() => setPainel({ tipo: 'nenhum' }), 8000);
    return () => clearTimeout(id);
  }, [painel]);

  const invalidar = useCallback(() => {
    void client.invalidateQueries({ queryKey: ['fila'] });
    void client.invalidateQueries({ queryKey: ['execucoes'] });
    void client.invalidateQueries({ queryKey: ['leitos'] });
    void client.invalidateQueries({ queryKey: ['reservas'] });
  }, [client]);

  async function iniciarLimpeza(leitoRef: string, manual: boolean, confirmar: boolean): Promise<void> {
    if (!cracha) return;
    setOcupado(true);
    try {
      const r = await apiFetch<ResultadoExecucao>('/execucoes/limpeza', {
        method: 'POST',
        body: JSON.stringify({ leitoRef, colaboradorToken: cracha.qrToken, confirmar, manual }),
      });
      if (r.pedir_confirmacao) {
        setConfirmarLeito({ leitoRef, mensagem: r.mensagem ?? 'Leito já está limpo. Iniciar nova limpeza?' });
        return;
      }
      tocarSucesso();
      setPainel({
        tipo: 'sucesso',
        titulo: `Em limpeza — ${r.identificacao}`,
        detalhe: r.reserva_id ? 'Reserva em preparação' : 'Limpeza sem demanda',
        chave: Date.now(),
      });
      invalidar();
    } catch (excecao) {
      tocarErro();
      setPainel({ tipo: 'erro', mensagem: mensagemDeErro(excecao), chave: Date.now() });
    } finally {
      setOcupado(false);
    }
  }

  async function finalizarLimpeza(leitoRef: string, tipoLimpeza: TipoLimpeza, manual: boolean): Promise<void> {
    if (!cracha) return;
    setOcupado(true);
    try {
      const r = await apiFetch<ResultadoExecucao>('/execucoes/limpeza/fim', {
        method: 'POST',
        body: JSON.stringify({ leitoRef, colaboradorToken: cracha.qrToken, tipoLimpeza, manual }),
      });
      tocarSucesso();
      setPainel({
        tipo: 'sucesso',
        titulo: `Limpo — ${r.identificacao}`,
        detalhe: 'Próxima etapa: vestir (camareira)',
        chave: Date.now(),
      });
      setFimPendente(null);
      invalidar();
    } catch (excecao) {
      tocarErro();
      setPainel({ tipo: 'erro', mensagem: mensagemDeErro(excecao), chave: Date.now() });
    } finally {
      setOcupado(false);
    }
  }

  const processarLeito = useCallback(
    async (leitoRef: string, manual: boolean): Promise<void> => {
      if (!cracha || ocupado) return;
      tocarBip();
      const execucoes = consultaExecucoes.data ?? [];
      const exec =
        execucoes.find((e) => e.leitoToken === leitoRef) ??
        execucoes.find((e) => e.leito === normalizarCodigo(leitoRef));
      const acao = resolverAcaoCarrinho(exec ?? null, cracha.id);

      if (acao.tipo === 'aguardar' || acao.tipo === 'outro_operador') {
        tocarErro();
        setPainel({ tipo: 'erro', mensagem: acao.mensagem, chave: Date.now() });
        return;
      }
      if (acao.tipo === 'finalizar') {
        setPainel({ tipo: 'nenhum' });
        setFimPendente({ leitoRef, identificacao: exec?.leito ?? normalizarCodigo(leitoRef) });
        return;
      }
      await iniciarLimpeza(leitoRef, manual, false);
    },
    [cracha, ocupado, consultaExecucoes.data, iniciarLimpeza],
  );

  function aoLer(texto: string): void {
    if (ocupado) return;
    if (!cracha) {
      const encontrada = (consultaColaboradoras.data ?? []).find((c) => c.qrToken === texto && c.ativo);
      if (!encontrada) {
        tocarErro();
        setPainel({ tipo: 'erro', mensagem: 'Crachá não reconhecido. Leia o QR pessoal (RF40).', chave: Date.now() });
        return;
      }
      const novo: Cracha = { id: encontrada.id, nome: encontrada.nome, qrToken: encontrada.qrToken };
      setCracha(novo);
      guardarCracha(novo);
      tocarSucesso();
      return;
    }
    void processarLeito(texto, false);
  }

  if (!cracha) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <div className="rounded-xl border bg-card p-4 text-center">
          <p className="text-lg font-semibold">Leia seu crachá</p>
          <p className="text-sm text-muted-foreground">QR pessoal da higienizadora (RF33/RF38).</p>
        </div>
        <LeitorQr ativo onResult={aoLer} legenda="Aponte para o crachá" />
        {(consultaColaboradoras.data ?? []).filter((c) => c.ativo).length > 0 && (
          <div className="rounded-xl border bg-card p-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Camera className="size-4" />
              Sem câmera? Toque no seu nome:
            </p>
            <div className="flex flex-wrap gap-2">
              {(consultaColaboradoras.data ?? [])
                .filter((c) => c.ativo)
                .map((c) => (
                  <Button
                    key={c.id}
                    variant="outline"
                    size="sm"
                    onClick={() => aoLer(c.qrToken)}
                  >
                    {c.nome}
                  </Button>
                ))}
            </div>
          </div>
        )}
        <PainelResultado painel={painel} aoFechar={() => setPainel({ tipo: 'nenhum' })} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div className="flex items-center justify-between rounded-xl border bg-card p-3">
        <div>
          <p className="font-semibold leading-tight">{cracha.nome}</p>
          <p className="text-xs text-muted-foreground">Crachá lido — aponte para o QR do leito</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setManualAberto(true)}>
            <Keyboard className="size-4" />
            Digitar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            title="Trocar de crachá / encerrar"
            onClick={() => {
              setCracha(null);
              guardarCracha(null);
              setPainel({ tipo: 'nenhum' });
            }}
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </div>

      <LeitorQr ativo onResult={aoLer} legenda="QR do leito" />

      {fimPendente && (
        <div className="flex flex-col gap-2 rounded-xl border-2 border-blue-600 bg-blue-50 p-4 dark:bg-blue-950/40">
          <p className="text-center text-sm text-muted-foreground">Fim da limpeza do leito</p>
          <p className="text-center text-2xl font-bold">{fimPendente.identificacao}</p>
          <p className="text-center text-xs text-muted-foreground">Escolha o tipo de limpeza (RN09)</p>
          {(Object.keys(TIPOS_LIMPEZA) as TipoLimpeza[]).map((tipo) => (
            <Button
              key={tipo}
              size="lg"
              className="h-16 text-lg"
              disabled={ocupado}
              onClick={() => void finalizarLimpeza(fimPendente.leitoRef, tipo, false)}
            >
              {TIPOS_LIMPEZA[tipo]}
            </Button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setFimPendente(null)}>
            Cancelar
          </Button>
        </div>
      )}

      {!fimPendente && <PainelResultado painel={painel} aoFechar={() => setPainel({ tipo: 'nenhum' })} />}

      <Dialog open={manualAberto} onOpenChange={setManualAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Digitar código do leito (RF37)</DialogTitle>
            <DialogDescription>
              Use quando o QR estiver ilegível. A entrada fica marcada como manual (RF37).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualRef.trim() === '') return;
              setManualAberto(false);
              void processarLeito(manualRef, true);
              setManualRef('');
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="manual-codigo">Identificação do leito</Label>
              <Input
                id="manual-codigo"
                value={manualRef}
                onChange={(e) => setManualRef(e.target.value)}
                placeholder="Ex.: 405B"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManualAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit">Registrar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmarLeito !== null} onOpenChange={(v) => !v && setConfirmarLeito(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar limpeza</DialogTitle>
            <DialogDescription>{confirmarLeito?.mensagem}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmarLeito(null)}>
              Não
            </Button>
            <Button
              disabled={ocupado}
              onClick={() => {
                if (!confirmarLeito) return;
                const ref = confirmarLeito.leitoRef;
                setConfirmarLeito(null);
                void iniciarLimpeza(ref, false, true);
              }}
            >
              Iniciar limpeza
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PainelResultado({ painel, aoFechar }: { painel: Painel; aoFechar: () => void }): ReactNode {
  if (painel.tipo === 'nenhum') {
    return (
      <p className="text-center text-xs text-muted-foreground">
        Leitura contínua: inicie a limpeza lendo o leito Sujo; para encerrar, leia o mesmo leito e escolha o tipo (RF33/RF34).
      </p>
    );
  }
  if (painel.tipo === 'sucesso') {
    return (
      <div className="rounded-xl border-2 border-green-600 bg-green-50 p-4 text-center dark:bg-green-950/40">
        <p className="text-xl font-bold text-green-800 dark:text-green-200">{painel.titulo}</p>
        <p className="text-sm text-green-700 dark:text-green-300">{painel.detalhe}</p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={aoFechar}>
          Nova leitura
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-xl border-2 border-red-600 bg-red-50 p-4 text-center dark:bg-red-950/40">
      <p className="font-semibold text-red-800 dark:text-red-200">Não foi possível registrar</p>
      <p className="text-sm text-red-700 dark:text-red-300">{painel.mensagem}</p>
      <Button variant="ghost" size="sm" className="mt-2" onClick={aoFechar}>
        Tentar de novo
      </Button>
    </div>
  );
}

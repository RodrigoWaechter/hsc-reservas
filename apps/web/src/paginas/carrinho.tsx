import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Keyboard } from 'lucide-react';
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
import { useExecucoesAbertas } from '@/lib/dados';
import { LeitorQr } from '@/componentes/leitor-qr';
import { FaixaCracha, IdentificarCracha, useCrachaSessao } from '@/componentes/identificar-cracha';
import { CronometroMeta } from '@/componentes/cronometro-meta';
import { DemandasCarrinho } from '@/componentes/demandas-carrinho';
import { useAvisoNovas } from '@/lib/demandas';
import { normalizarCodigo, resolverAcaoCarrinho } from '@/lib/logica-carrinho';
import { tocarBip, tocarErro, tocarSucesso } from '@/lib/som';
import { TIPOS_LIMPEZA, type DemandaCarrinho, type ExecucaoAberta, type ResultadoExecucao } from '@/lib/tipos';

type TipoLimpeza = 'LEITO' | 'TERMINAL_PARCIAL' | 'TERMINAL_COMPLETA';

type Painel =
  | { tipo: 'nenhum' }
  | { tipo: 'sucesso'; titulo: string; detalhe: string; chave: number }
  | { tipo: 'erro'; mensagem: string; chave: number };

function mensagemDeErro(excecao: unknown): string {
  return excecao instanceof ErroApi ? excecao.mensagem : 'Falha de comunicação. Tente de novo (RF40).';
}

export function PaginaCarrinho(): ReactNode {
  const client = useQueryClient();
  const consultaExecucoes = useExecucoesAbertas();
  const consultaDemandas = useQuery({
    queryKey: ['demandas', 'carrinho'],
    queryFn: () => apiFetch<DemandaCarrinho[]>('/demandas/carrinho'),
  });
  const idsDemandas = useMemo(() => consultaDemandas.data?.map((d) => d.id), [consultaDemandas.data]);
  useAvisoNovas(idsDemandas, () => 'Novo leito para limpar');

  const [cracha, setCracha] = useCrachaSessao('hsc.carrinho.cracha');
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
    void processarLeito(texto, false);
  }

  if (!cracha) {
    return <IdentificarCracha funcao="HIGIENIZACAO" aoIdentificar={setCracha} />;
  }

  return (
    <div className="ampliar-toque mx-auto flex w-full max-w-md flex-col gap-4 md:max-w-xl">
      <FaixaCracha
        cracha={cracha}
        legenda="Crachá lido — aponte para o QR do leito"
        aoTrocar={() => {
          setCracha(null);
          setPainel({ tipo: 'nenhum' });
        }}
      >
        <Button variant="outline" size="sm" onClick={() => setManualAberto(true)}>
          <Keyboard className="size-4" />
          Digitar
        </Button>
      </FaixaCracha>

      <LeitorQr ativo onResult={aoLer} legenda="QR do leito" />

      <MinhasLimpezas
        execucoes={(consultaExecucoes.data ?? []).filter(
          (e) => e.etapa === 'LIMPEZA' && e.inicio_colaborador_id === cracha.id,
        )}
      />

      <DemandasCarrinho
        demanda={consultaDemandas.data?.[0]}
        ocupado={(consultaExecucoes.data ?? []).some(
          (e) => e.etapa === 'LIMPEZA' && e.inicio_colaborador_id === cracha.id,
        )}
      />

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
                placeholder="Ex.: AL-405B"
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

function MinhasLimpezas({ execucoes }: { execucoes: ExecucaoAberta[] }): ReactNode {
  if (execucoes.length === 0) return null;
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 text-sm font-medium">Suas limpezas em andamento</p>
      <div className="flex flex-col gap-2">
        {execucoes.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-2">
            <span className="text-lg font-bold">{e.leito}</span>
            <CronometroMeta inicio={e.inicio_em} metaMinutos={e.meta_minutos} tamanho="grande" />
          </div>
        ))}
      </div>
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

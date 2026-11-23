import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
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
import { DialogoChecklistVestir, type ChecklistPreenchido } from '@/componentes/checklist-vestir';
import { CronometroMeta } from '@/componentes/cronometro-meta';
import { FaixaCracha, IdentificarCracha, useCrachaSessao } from '@/componentes/identificar-cracha';
import { LeitorQr } from '@/componentes/leitor-qr';
import { ProximoVestir } from '@/componentes/proximo-vestir';
import { apiFetch, ErroApi } from '@/lib/api';
import { useExecucoesAbertas, useFila } from '@/lib/dados';
import { normalizarCodigo } from '@/lib/logica-carrinho';
import { tocarBip, tocarErro, tocarLeitoPronto, tocarSucesso } from '@/lib/som';
import { enviarFotos } from '@/lib/tickets';
import type { ResultadoExecucao } from '@/lib/tipos';

export function PaginaVestir(): ReactNode {
  const client = useQueryClient();
  const consultaFila = useFila();
  const consultaExecucoes = useExecucoesAbertas();
  const [cracha, setCracha] = useCrachaSessao('hsc.vestir.cracha');
  const [manualAberto, setManualAberto] = useState(false);
  const [manualRef, setManualRef] = useState('');

  const [ocupado, setOcupado] = useState(false);
  const [checklistDe, setChecklistDe] = useState<{
    leitoToken: string;
    leito: string;
    nome_paciente: string | null;
  } | null>(null);
  const fecharChecklist = useCallback(() => setChecklistDe(null), []);

  const aVestir = (consultaFila.data ?? [])
    .filter((i) => i.estado === 'LIMPO')
    .sort(
      (a, b) =>
        (a.prioridade ?? 4) - (b.prioridade ?? 4) ||
        a.setor.localeCompare(b.setor) ||
        a.leito.localeCompare(b.leito),
    );
  const emArrumacao = (consultaExecucoes.data ?? [])
    .filter((e) => e.etapa === 'VESTIR')
    .sort((a, b) => new Date(a.inicio_em).getTime() - new Date(b.inicio_em).getTime());

  function invalidar(): void {
    void client.invalidateQueries({ queryKey: ['fila'] });
    void client.invalidateQueries({ queryKey: ['execucoes'] });
    void client.invalidateQueries({ queryKey: ['leitos'] });
    void client.invalidateQueries({ queryKey: ['reservas'] });
  }

  async function iniciarVestir(leitoToken: string, leito: string, manual = false): Promise<void> {
    if (!cracha) return;
    setOcupado(true);
    try {
      await apiFetch('/execucoes/vestir', {
        method: 'POST',
        body: JSON.stringify({
          leitoRef: leitoToken,
          colaboradorToken: cracha.qrToken,
          manual,
        }),
      });
      tocarSucesso();
      toast.success(`Vestir iniciado no leito ${leito} (RF35).`);
      invalidar();
    } catch (excecao) {
      tocarErro();
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao iniciar o vestir.');
    } finally {
      setOcupado(false);
    }
  }

  async function finalizarVestir(
    exec: {
      leitoToken: string;
      leito: string;
      nome_paciente: string | null;
    },
    checklist: ChecklistPreenchido,
    fotosManutencao: Record<number, string[]> = {},
  ): Promise<void> {
    if (!cracha) return;
    setOcupado(true);
    try {
      const r = await apiFetch<ResultadoExecucao>('/execucoes/vestir/fim', {
        method: 'POST',
        body: JSON.stringify({
          leitoRef: exec.leitoToken,
          colaboradorToken: cracha.qrToken,
          checklist,
        }),
      });
      setChecklistDe(null);
      invalidar();
      if (r.manutencao) {
        const numeros = (r.tickets ?? []).map((t) => `#${t.numero}`).join(', ');
        toast.warning(
          `Checklist registrado com ${r.manutencao} ${r.manutencao === 1 ? 'item' : 'itens'} para manutenção.`,
          numeros ? { description: `Ticket ${numeros} aberto para a manutenção.` } : undefined,
        );
        let falhas = 0;
        for (const t of r.tickets ?? []) {
          const fotos = fotosManutencao[t.ordem] ?? [];
          if (fotos.length > 0) falhas += await enviarFotos(t.id, 'ABERTURA', fotos);
        }
        if (falhas > 0) {
          toast.warning(`${falhas} foto(s) não foram enviadas. Avise a gestão de manutenção.`);
        }
      }
      if (r.reserva_id) {
        tocarLeitoPronto();
        toast.success(
          exec.nome_paciente
            ? `Leito ${r.identificacao} pronto — ${exec.nome_paciente} pode receber (RN16).`
            : `Leito ${r.identificacao} pronto — reserva atendida (RN16).`,
        );
      } else {
        tocarSucesso();
        toast.info(`Leito ${r.identificacao} ficou Pronto (antecipado) — RF36.`);
      }
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao finalizar o vestir.');
    } finally {
      setOcupado(false);
    }
  }

  function ehMeu(exec: { inicio_colaborador_id: string | null }): boolean {
    return exec.inicio_colaborador_id === null || exec.inicio_colaborador_id === cracha?.id;
  }

  function aoLerLeito(texto: string, manual = false): void {
    if (ocupado) return;
    tocarBip();
    const codigo = normalizarCodigo(texto);
    const exec = emArrumacao.find((e) => e.leitoToken === texto || e.leito === codigo);
    if (exec) {
      if (!ehMeu(exec)) {
        tocarErro();
        toast.error(
          `Vestir do leito ${exec.leito} em andamento por ${exec.colaboradora ?? 'outra camareira'}; quem iniciou finaliza (RN11).`,
        );
        return;
      }
      setChecklistDe({
        leitoToken: exec.leitoToken,
        leito: exec.leito,
        nome_paciente: exec.nome_paciente,
      });
      return;
    }
    const item = aVestir.find((i) => i.leito_token === texto || i.leito === codigo);
    if (item) {
      void iniciarVestir(item.leito_token, item.leito, manual);
      return;
    }
    void iniciarVestir(texto, codigo, manual);
  }

  if (!cracha) {
    return <IdentificarCracha funcao="CAMAREIRA" aoIdentificar={setCracha} />;
  }

  const meus = emArrumacao.filter((e) => e.inicio_colaborador_id === cracha.id);

  return (
    <div className="ampliar-toque mx-auto flex w-full max-w-md flex-col gap-4 md:max-w-xl">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-xl font-semibold">Vestir leito</h1>
          <p className="text-sm text-muted-foreground">
            Leia o QR do leito para iniciar e, ao terminar, leia de novo e preencha o checklist
            antes de entregar o leito (RF35/RF36). Os leitos a vestir aparecem em Demandas.
          </p>
        </div>
        <FaixaCracha
          cracha={cracha}
          legenda="Crachá lido"
          aoTrocar={() => {
            setCracha(null);
            setChecklistDe(null);
          }}
        >
          <Button variant="outline" size="sm" onClick={() => setManualAberto(true)}>
            <Keyboard className="size-4" />
            Digitar
          </Button>
        </FaixaCracha>
        <div>
          <LeitorQr
            ativo={!checklistDe && !manualAberto && !ocupado}
            onResult={(texto) => aoLerLeito(texto)}
            legenda="QR do leito"
          />
          <p className="mt-1 text-center text-xs text-muted-foreground">
            Leito Limpo: inicia o vestir. Leito em arrumação: abre o checklist para finalizar.
          </p>
        </div>
      </div>

      {meus.length > 0 && (
        <div className="mx-auto w-full max-w-md rounded-xl border bg-card p-3 md:max-w-xl">
          <p className="mb-2 text-sm font-medium">Seus vestires em andamento</p>
          <div className="flex flex-col gap-2">
            {meus.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold">{e.leito}</span>
                <CronometroMeta
                  inicio={e.inicio_em}
                  metaMinutos={e.meta_minutos}
                  tamanho="grande"
                />
              </div>
            ))}
          </div>
        </div>
      )}
      <ProximoVestir colaboradorId={cracha.id} ocupado={meus.length > 0} />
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
              aoLerLeito(manualRef, true);
              setManualRef('');
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="vestir-manual">Identificação do leito</Label>
              <Input
                id="vestir-manual"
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
      {checklistDe && (
        <DialogoChecklistVestir
          leitoToken={checklistDe.leitoToken}
          leito={checklistDe.leito}
          enviando={ocupado}
          aoFechar={fecharChecklist}
          aoConfirmar={(ck, fotos) => void finalizarVestir(checklistDe, ck, fotos)}
        />
      )}
    </div>
  );
}

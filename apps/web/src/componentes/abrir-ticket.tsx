import { useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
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
import { IdentificarCracha, useCrachaSessao } from '@/componentes/identificar-cracha';
import { SeletorFotos } from '@/componentes/fotos-ticket';
import { apiFetch, ErroApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { tocarSucesso } from '@/lib/som';
import { enviarFotos, useLeitosTicket } from '@/lib/tickets';

const CLASSE_CAMPO =
  'flex w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

export function DialogoAbrirTicket({
  aoFechar,
  leitoInicial,
}: {
  aoFechar: () => void;
  leitoInicial?: string;
}): ReactNode {
  const { usuario } = useAuth();
  const client = useQueryClient();
  const ehCamareira = usuario?.perfil === 'CAMAREIRA';
  const [cracha, setCracha] = useCrachaSessao('hsc.vestir.cracha');
  const leitos = useLeitosTicket();
  const [leitoId, setLeitoId] = useState(leitoInicial ?? '');
  const [outroLocal, setOutroLocal] = useState(false);
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  const porSetor = useMemo(() => {
    const mapa = new Map<string, { id: string; identificacao: string }[]>();
    for (const l of leitos.data ?? []) {
      mapa.set(l.setor, [...(mapa.get(l.setor) ?? []), l]);
    }
    return [...mapa.entries()];
  }, [leitos.data]);

  async function enviar(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!outroLocal && !leitoId) {
      toast.error('Escolha o leito ou marque "Outro local".');
      return;
    }
    if (outroLocal && local.trim() === '') {
      toast.error('Diga onde está o problema.');
      return;
    }
    if (ehCamareira && fotos.length === 0) {
      toast.error('Tire ao menos uma foto do problema.');
      return;
    }
    setEnviando(true);
    try {
      const ticket = await apiFetch<{ id: string; numero: number }>('/tickets', {
        method: 'POST',
        body: JSON.stringify({
          leitoId: outroLocal ? null : leitoId,
          local: outroLocal ? local.trim() : null,
          descricao: descricao.trim(),
          colaboradorToken: ehCamareira ? cracha?.qrToken : null,
        }),
      });
      const falhas = await enviarFotos(ticket.id, 'ABERTURA', fotos);
      void client.invalidateQueries({ queryKey: ['tickets'] });
      tocarSucesso();
      toast.success(`Ticket #${ticket.numero} aberto. A manutenção já foi avisada.`);
      if (falhas > 0) {
        toast.warning(`${falhas} foto(s) não foram enviadas. Abra o ticket e tente de novo.`);
      }
      aoFechar();
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao abrir o ticket.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Abrir ticket de manutenção</DialogTitle>
          <DialogDescription>
            {ehCamareira && cracha
              ? `Aberto por ${cracha.nome}. Tire uma foto do problema.`
              : 'Descreva o problema; a gestão de manutenção encaminha para a oficina.'}
          </DialogDescription>
        </DialogHeader>

        {ehCamareira && !cracha ? (
          <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
            <IdentificarCracha funcao="CAMAREIRA" aoIdentificar={setCracha} />
          </div>
        ) : (
          <form onSubmit={(e) => void enviar(e)} className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="ticket-leito">Onde?</Label>
                {!outroLocal && (
                  <select
                    id="ticket-leito"
                    className={`${CLASSE_CAMPO} h-11`}
                    value={leitoId}
                    onChange={(e) => setLeitoId(e.target.value)}
                  >
                    <option value="">Escolha o leito…</option>
                    {porSetor.map(([setor, lista]) => (
                      <optgroup key={setor} label={setor}>
                        {lista.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.identificacao}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
                {outroLocal && (
                  <Input
                    id="ticket-local"
                    className="h-11"
                    placeholder="Ex.: corredor do 4º andar, banheiro da recepção"
                    value={local}
                    maxLength={200}
                    onChange={(e) => setLocal(e.target.value)}
                  />
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={outroLocal}
                    onChange={(e) => setOutroLocal(e.target.checked)}
                  />
                  Outro local (não é um leito)
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="ticket-descricao">O que está acontecendo?</Label>
                <textarea
                  id="ticket-descricao"
                  required
                  className={`${CLASSE_CAMPO} min-h-24 py-2`}
                  placeholder="Ex.: lâmpada da cabeceira queimada"
                  value={descricao}
                  maxLength={1000}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label>Fotos {ehCamareira ? '' : '(opcional)'}</Label>
                <SeletorFotos fotos={fotos} aoMudar={setFotos} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="submit" className="h-10" disabled={enviando || !descricao.trim()}>
                {enviando ? 'Enviando…' : 'Abrir ticket'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

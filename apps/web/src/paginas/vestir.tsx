import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BedDouble } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiFetch, ErroApi } from '@/lib/api';
import { useExecucoesAbertas, useFila } from '@/lib/dados';
import { formatarDecorrido } from '@/lib/decorrido';
import { useTick } from '@/lib/tique';
import { tocarLeitoPronto, tocarSucesso } from '@/lib/som';
import { ROTULO_PRIORIDADE, type ResultadoExecucao } from '@/lib/tipos';

export function PaginaVestir(): ReactNode {
  const client = useQueryClient();
  const consultaFila = useFila();
  const consultaExecucoes = useExecucoesAbertas();
  useTick(30000);

  const [ocupado, setOcupado] = useState(false);

  const agora = new Date();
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

  async function iniciarVestir(leitoToken: string, leito: string): Promise<void> {
    setOcupado(true);
    try {
      await apiFetch('/execucoes/vestir', {
        method: 'POST',
        body: JSON.stringify({ leitoRef: leitoToken, manual: false }),
      });
      tocarSucesso();
      toast.success(`Vestir iniciado no leito ${leito} (RF35).`);
      invalidar();
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao iniciar o vestir.');
    } finally {
      setOcupado(false);
    }
  }

  async function finalizarVestir(exec: {
    leitoToken: string;
    leito: string;
    nome_paciente: string | null;
  }): Promise<void> {
    setOcupado(true);
    try {
      const r = await apiFetch<ResultadoExecucao>('/execucoes/vestir/fim', {
        method: 'POST',
        body: JSON.stringify({ leitoRef: exec.leitoToken }),
      });
      invalidar();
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

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Vestir leito</h1>
        <p className="text-sm text-muted-foreground">
          Fila de vestir em tempo real (RF32): inicie nos leitos Limpos e finalize na arrumação
          (RF35/RF36).
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              A vestir{' '}
              <span className="text-sm font-normal text-muted-foreground">({aVestir.length})</span>
            </CardTitle>
            <CardDescription>
              Leitos limpos aguardando arrumação; com reserva têm prioridade
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {aVestir.map((item) => (
              <div
                key={item.leito_id}
                className="flex flex-wrap items-center gap-2 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {item.leito}
                    <span className="ml-2 text-sm text-muted-foreground">{item.setor}</span>
                  </p>
                  {item.reserva_id ? (
                    <p className="text-sm">
                      {item.nome_paciente ?? '—'}
                      {item.atendimento ? ` (${item.atendimento})` : ''}
                      {item.isolamento ? ` · ${item.isolamento}` : ''}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Sem reserva — ficará Pronto (antecipado)
                    </p>
                  )}
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {item.prioridade !== null && (
                    <Badge variant="outline">
                      {ROTULO_PRIORIDADE[item.prioridade] ?? `P${item.prioridade}`}
                    </Badge>
                  )}
                  <Button
                    size="sm"
                    disabled={ocupado}
                    onClick={() => void iniciarVestir(item.leito_token, item.leito)}
                  >
                    <BedDouble className="size-4" />
                    Iniciar vestir
                  </Button>
                </div>
              </div>
            ))}
            {aVestir.length === 0 && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                Nenhum leito limpo na fila.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Em arrumação{' '}
              <span className="text-sm font-normal text-muted-foreground">
                ({emArrumacao.length})
              </span>
            </CardTitle>
            <CardDescription>
              Ao finalizar: com reserva fica Atendida (RN16); sem reserva, Pronto antecipado (RF36)
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {emArrumacao.map((exec) => (
              <div
                key={exec.id}
                className="flex flex-wrap items-center gap-2 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {exec.leito}
                    {exec.entrada_manual && (
                      <Badge variant="outline" className="ml-2 text-xs">
                        Manual
                      </Badge>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {exec.reserva_id
                      ? `${exec.nome_paciente ?? '—'}${exec.atendimento ? ` (${exec.atendimento})` : ''}`
                      : 'Sem reserva — Pronto antecipado'}
                    {' · '}
                    iniciado há {formatarDecorrido(exec.inicio_em, agora)}
                  </p>
                </div>
                <Button
                  className="ml-auto"
                  size="sm"
                  disabled={ocupado}
                  onClick={() =>
                    void finalizarVestir({
                      leitoToken: exec.leitoToken,
                      leito: exec.leito,
                      nome_paciente: exec.nome_paciente,
                    })
                  }
                >
                  Finalizar vestir
                </Button>
              </div>
            ))}
            {emArrumacao.length === 0 && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                Nenhum vestir em andamento.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

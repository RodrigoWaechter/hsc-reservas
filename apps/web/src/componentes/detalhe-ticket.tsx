import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Check, ClipboardCheck, Copy, Hammer, Send, Undo2, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { GaleriaFotos, SeletorFotos } from '@/componentes/fotos-ticket';
import { apiFetch, ErroApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatarDataHora } from '@/lib/decorrido';
import {
  ESTADOS_TICKET,
  ROTULO_TEMPO_ETAPA,
  TIPOS_EVENTO,
  copiarTexto,
  enviarFotos,
  formatarDuracao,
  ondeTicket,
  temposPorEtapa,
  textoParaSistemaInterno,
  ticketAberto,
  useOficinas,
  useTicket,
  type TicketDetalhe,
} from '@/lib/tickets';
import { useTick } from '@/lib/tique';
import { cn } from '@/lib/utils';

type Acao = 'encaminhar' | 'iniciar' | 'concluir' | 'devolver' | 'cancelar' | 'registrar';

const CLASSE_CAMPO =
  'flex w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

export function EtiquetaEstado({ estado }: { estado: TicketDetalhe['estado'] }): ReactNode {
  const info = ESTADOS_TICKET[estado];
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap', info.classe)}>
      {info.rotulo}
    </Badge>
  );
}

function PainelAcao({
  ticket,
  acao,
  aoFechar,
}: {
  ticket: TicketDetalhe;
  acao: Acao;
  aoFechar: () => void;
}): ReactNode {
  const client = useQueryClient();
  const oficinas = useOficinas();
  const [oficinaId, setOficinaId] = useState(ticket.oficina_id ?? '');
  const [responsavelId, setResponsavelId] = useState('');
  const [texto, setTexto] = useState('');
  const [protocolo, setProtocolo] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  const oficinaDoTicket = oficinas.data?.find((o) => o.id === ticket.oficina_id);
  const oficinaEscolhida = oficinas.data?.find((o) => o.id === oficinaId);
  const colaboradores = (oficinaDoTicket?.colaboradores ?? []).filter((c) => c.ativo);
  const terceirizada = oficinaDoTicket?.terceirizada ?? false;

  const textoObrigatorio = acao === 'concluir' || acao === 'devolver' || acao === 'cancelar';
  const rotuloTexto: Record<Acao, string> = {
    encaminhar: 'Recado para a oficina (opcional)',
    iniciar: terceirizada ? 'Empresa / quem vai atender (opcional)' : 'Observação (opcional)',
    concluir: 'O que foi feito?',
    devolver: 'Por que volta para a oficina?',
    cancelar: 'Motivo do cancelamento',
    registrar: 'Observação (opcional)',
  };

  async function confirmar(): Promise<void> {
    if (textoObrigatorio && texto.trim() === '') {
      toast.error('Preencha o texto antes de confirmar.');
      return;
    }
    if (acao === 'encaminhar' && !oficinaId) {
      toast.error('Escolha a oficina.');
      return;
    }
    if (acao === 'iniciar' && !terceirizada && !responsavelId) {
      toast.error('Escolha quem vai fazer o reparo.');
      return;
    }
    const obs = texto.trim() || null;
    const rotas: Record<Acao, [string, unknown]> = {
      encaminhar: ['encaminhar', { oficinaId, observacao: obs }],
      iniciar: ['iniciar', { responsavelId: responsavelId || null, observacao: obs }],
      concluir: ['concluir', { observacao: obs }],
      devolver: ['revisar', { aprovado: false, observacao: obs }],
      cancelar: ['cancelar', { motivo: obs }],
      registrar: ['registrar', { protocolo: protocolo.trim() || null, observacao: obs }],
    };
    const [rota, corpo] = rotas[acao];
    setEnviando(true);
    try {
      if (acao === 'concluir' && fotos.length > 0) {
        const falhas = await enviarFotos(ticket.id, 'CONCLUSAO', fotos);
        if (falhas > 0) toast.warning(`${falhas} foto(s) não foram enviadas.`);
      }
      await apiFetch(`/tickets/${ticket.id}/${rota}`, {
        method: 'POST',
        body: JSON.stringify(corpo),
      });
      void client.invalidateQueries({ queryKey: ['tickets'] });
      toast.success(
        acao === 'registrar' ? `Ticket #${ticket.numero} registrado.` : 'Ticket atualizado.',
      );
      aoFechar();
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao atualizar o ticket.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
      {acao === 'encaminhar' && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="acao-oficina">Oficina</Label>
          <select
            id="acao-oficina"
            className={`${CLASSE_CAMPO} h-11`}
            value={oficinaId}
            onChange={(e) => setOficinaId(e.target.value)}
          >
            <option value="">Escolha a oficina…</option>
            {(oficinas.data ?? [])
              .filter((o) => o.ativo)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                  {o.terceirizada ? ' (serviço terceiro)' : ''}
                </option>
              ))}
          </select>
          {oficinaEscolhida?.orientacao && (
            <p className="text-xs text-amber-800">{oficinaEscolhida.orientacao}</p>
          )}
        </div>
      )}

      {acao === 'iniciar' && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="acao-responsavel">
            Quem vai fazer o reparo{terceirizada ? ' (opcional)' : ''}
          </Label>
          <select
            id="acao-responsavel"
            className={`${CLASSE_CAMPO} h-11`}
            value={responsavelId}
            onChange={(e) => setResponsavelId(e.target.value)}
          >
            <option value="">{terceirizada ? 'Serviço terceiro' : 'Escolha…'}</option>
            {colaboradores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          {!terceirizada && colaboradores.length === 0 && (
            <p className="text-xs text-destructive">
              Nenhum colaborador nesta oficina. Peça à gestão de manutenção para alocar.
            </p>
          )}
        </div>
      )}

      {acao === 'registrar' && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="acao-protocolo">Número do chamado no sistema interno (opcional)</Label>
          <input
            id="acao-protocolo"
            className={`${CLASSE_CAMPO} h-11`}
            value={protocolo}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => setProtocolo(e.target.value)}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="acao-texto">{rotuloTexto[acao]}</Label>
        <textarea
          id="acao-texto"
          className={`${CLASSE_CAMPO} min-h-20 py-2`}
          value={texto}
          maxLength={1000}
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>

      {acao === 'concluir' && (
        <div className="flex flex-col gap-2">
          <Label>Foto do reparo (opcional)</Label>
          <SeletorFotos fotos={fotos} aoMudar={setFotos} />
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={aoFechar}>
          Voltar
        </Button>
        <Button
          type="button"
          variant={acao === 'cancelar' ? 'destructive' : 'default'}
          disabled={enviando}
          onClick={() => void confirmar()}
        >
          {enviando ? 'Enviando…' : 'Confirmar'}
        </Button>
      </div>
    </div>
  );
}

function BotoesAcao({
  ticket,
  aoEscolher,
}: {
  ticket: TicketDetalhe;
  aoEscolher: (acao: Acao) => void;
}): ReactNode {
  const client = useQueryClient();
  const { usuario } = useAuth();
  const [aprovando, setAprovando] = useState(false);
  const perfil = usuario?.perfil;
  const gestao = perfil === 'GESTAO_MANUTENCAO' || perfil === 'ADMIN';
  const reparo = gestao || perfil === 'OFICINA';
  // Enquanto a manutenção não usa o sistema, a gestão da higienização leva o ticket
  // para o sistema interno do hospital.
  const registra = perfil === 'GESTAO_HIGIENIZACAO' || perfil === 'ADMIN';
  const cancela = gestao || perfil === 'GESTAO_HIGIENIZACAO';
  const e = ticket.estado;

  async function copiar(): Promise<void> {
    if (await copiarTexto(textoParaSistemaInterno(ticket))) {
      toast.success('Texto copiado. Cole no sistema interno.');
    } else {
      toast.error('Não foi possível copiar. Selecione o texto do ticket e copie à mão.');
    }
  }

  async function aprovar(): Promise<void> {
    setAprovando(true);
    try {
      await apiFetch(`/tickets/${ticket.id}/revisar`, {
        method: 'POST',
        body: JSON.stringify({ aprovado: true, observacao: null }),
      });
      void client.invalidateQueries({ queryKey: ['tickets'] });
      toast.success(`Ticket #${ticket.numero} finalizado.`);
    } catch (excecao) {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao finalizar.');
    } finally {
      setAprovando(false);
    }
  }

  const botoes: ReactNode[] = [];
  if (registra && ticketAberto(ticket)) {
    botoes.push(
      <Button key="copiar" variant="outline" className="h-11" onClick={() => void copiar()}>
        <Copy className="size-4" />
        Copiar texto
      </Button>,
      <Button
        key="registrar"
        variant={perfil === 'GESTAO_HIGIENIZACAO' ? 'default' : 'outline'}
        className="h-11"
        onClick={() => aoEscolher('registrar')}
      >
        <ClipboardCheck className="size-4" />
        Registrei no sistema interno
      </Button>,
    );
  }
  if (gestao && e === 'AGUARDANDO_REVISAO') {
    botoes.push(
      <Button key="aprovar" className="h-11" disabled={aprovando} onClick={() => void aprovar()}>
        <Check className="size-4" />
        Aprovar e finalizar
      </Button>,
      <Button
        key="devolver"
        variant="outline"
        className="h-11"
        onClick={() => aoEscolher('devolver')}
      >
        <Undo2 className="size-4" />
        Devolver à oficina
      </Button>,
    );
  }
  if (gestao && (e === 'ABERTO' || e === 'ENCAMINHADO' || e === 'EM_REPARO')) {
    botoes.push(
      <Button
        key="encaminhar"
        variant={e === 'ABERTO' ? 'default' : 'outline'}
        className="h-11"
        onClick={() => aoEscolher('encaminhar')}
      >
        <Send className="size-4" />
        {e === 'ABERTO' ? 'Encaminhar à oficina' : 'Trocar oficina'}
      </Button>,
    );
  }
  if (reparo && e === 'ENCAMINHADO') {
    botoes.push(
      <Button
        key="iniciar"
        variant={perfil === 'OFICINA' ? 'default' : 'outline'}
        className="h-11"
        onClick={() => aoEscolher('iniciar')}
      >
        <Hammer className="size-4" />
        Iniciar reparo
      </Button>,
    );
  }
  if (reparo && e === 'EM_REPARO') {
    botoes.push(
      <Button
        key="concluir"
        variant={perfil === 'OFICINA' ? 'default' : 'outline'}
        className="h-11"
        onClick={() => aoEscolher('concluir')}
      >
        <Wrench className="size-4" />
        Concluir reparo
      </Button>,
    );
  }
  if (cancela && ticketAberto(ticket)) {
    botoes.push(
      <Button
        key="cancelar"
        variant="ghost"
        className="h-11 text-destructive"
        onClick={() => aoEscolher('cancelar')}
      >
        <Ban className="size-4" />
        Cancelar ticket
      </Button>,
    );
  }
  if (botoes.length === 0) return null;
  return <div className="flex flex-wrap gap-2">{botoes}</div>;
}

export function DialogoDetalheTicket({
  ticketId,
  aoFechar,
}: {
  ticketId: string;
  aoFechar: () => void;
}): ReactNode {
  const consulta = useTicket(ticketId);
  const { usuario } = useAuth();
  const [acao, setAcao] = useState<Acao | null>(null);
  useTick(30_000);
  const agora = Date.now();
  const t = consulta.data;

  const fotosAbertura = t?.lista_fotos.filter((f) => f.etapa === 'ABERTURA') ?? [];
  const fotosReparo = t?.lista_fotos.filter((f) => f.etapa === 'CONCLUSAO') ?? [];
  const tempos = t ? temposPorEtapa(t.eventos, agora) : [];
  const total = t
    ? (t.encerrado_em ? new Date(t.encerrado_em).getTime() : agora) -
      new Date(t.aberto_em).getTime()
    : 0;

  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Ticket #{t?.numero ?? '…'}
            {t && <EtiquetaEstado estado={t.estado} />}
          </DialogTitle>
          <DialogDescription>{t ? ondeTicket(t) : 'Carregando…'}</DialogDescription>
        </DialogHeader>

        {consulta.isError && (
          <p className="text-sm text-destructive">Não foi possível carregar o ticket.</p>
        )}

        {t && (
          <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-2">
            <div className="rounded-lg border p-3">
              <p className="whitespace-pre-wrap">{t.descricao}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Aberto por {t.aberto_por_nome} em {formatarDataHora(t.aberto_em)}
                {t.origem === 'CHECKLIST' && ' · pelo checklist do vestir'}
              </p>
              {t.oficina && (
                <p className="mt-1 text-sm">
                  Oficina: <span className="font-medium">{t.oficina}</span>
                  {t.responsavel && (
                    <>
                      {' '}
                      · Responsável: <span className="font-medium">{t.responsavel}</span>
                    </>
                  )}
                </p>
              )}
              {t.protocolo_externo && (
                <p className="mt-1 text-sm">
                  Chamado no sistema interno:{' '}
                  <span className="font-medium">{t.protocolo_externo}</span>
                </p>
              )}
              {t.oficina_orientacao && ticketAberto(t) && (
                <p className="mt-1 text-xs text-amber-800">{t.oficina_orientacao}</p>
              )}
            </div>

            {fotosAbertura.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Fotos do problema</p>
                <GaleriaFotos ticketId={t.id} numero={t.numero} fotos={fotosAbertura} />
              </div>
            )}
            {fotosReparo.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Fotos do reparo</p>
                <GaleriaFotos
                  ticketId={t.id}
                  numero={t.numero}
                  fotos={fotosReparo}
                  rotulo="reparo"
                />
              </div>
            )}

            {acao ? (
              <PainelAcao ticket={t} acao={acao} aoFechar={() => setAcao(null)} />
            ) : (
              <BotoesAcao ticket={t} aoEscolher={setAcao} />
            )}

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Tempo em cada etapa</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {tempos.map(({ etapa, ms }) => (
                  <div key={etapa} className="rounded-md border p-2">
                    <p className="text-xs text-muted-foreground">
                      {etapa === 'ABERTO' &&
                      (usuario?.perfil === 'GESTAO_HIGIENIZACAO' || t.estado === 'REGISTRADO')
                        ? 'Esperando registro'
                        : ROTULO_TEMPO_ETAPA[etapa]}
                    </p>
                    <p className="font-semibold tabular-nums">{formatarDuracao(ms)}</p>
                  </div>
                ))}
                <div className="rounded-md border bg-muted/50 p-2">
                  <p className="text-xs text-muted-foreground">
                    {t.encerrado_em ? 'Tempo total' : 'Aberto há'}
                  </p>
                  <p className="font-semibold tabular-nums">{formatarDuracao(total)}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Linha do tempo</p>
              <ol className="relative flex flex-col gap-3 border-l pl-4">
                {t.eventos.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary" />
                    <p className="text-sm font-medium">
                      {TIPOS_EVENTO[e.tipo] ?? e.tipo}
                      {e.oficina && (e.tipo === 'ENCAMINHADO' || e.tipo === 'REENCAMINHADO')
                        ? ` — ${e.oficina}`
                        : ''}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatarDataHora(e.ocorrido_em)} · {e.autor_nome ?? '—'}
                      {e.colaborador && e.tipo === 'REPARO_INICIADO'
                        ? ` · com ${e.colaborador}`
                        : ''}
                    </p>
                    {e.observacao && (
                      <p className="mt-1 rounded-md bg-muted px-2 py-1 text-sm whitespace-pre-wrap">
                        {e.observacao}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

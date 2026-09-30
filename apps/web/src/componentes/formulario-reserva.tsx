import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiFetch, ErroApi } from '@/lib/api';
import { useConvenios, useTiposLeito } from '@/lib/dados';
import type { Reserva } from '@/lib/tipos';

interface ErroDuplicidade {
  reservaId: string;
  nomePaciente: string;
}

function corpoDoFormulario(
  setorId: string,
  atendimento: string,
  nome: string,
  nascimento: string,
  sexo: string | null,
  tipoLeitoId: string | null,
  convenioId: string | null,
  medico: string,
  isolamento: string,
  observacao: string,
  confirmarDuplicidade: boolean,
): Record<string, unknown> {
  return {
    setorOrigemId: setorId,
    atendimento: atendimento.trim() === '' ? null : atendimento.trim(),
    nomePaciente: nome.trim() === '' ? null : nome.trim(),
    dataNascimento: nascimento === '' ? null : nascimento,
    sexo,
    tipoLeitoId,
    convenioId,
    medico: medico.trim() === '' ? null : medico.trim(),
    isolamento: isolamento.trim() === '' ? null : isolamento.trim(),
    observacao: observacao.trim() === '' ? null : observacao.trim(),
    confirmarDuplicidade,
  };
}

export function FormularioReserva({
  aberto,
  aoFechar,
  reserva,
  setoresDisponiveis,
  setorPadrao,
}: {
  aberto: boolean;
  aoFechar: (salvo: boolean) => void;
  reserva: Reserva | null;
  setoresDisponiveis: { id: string; nome: string; solicitante?: boolean }[];
  setorPadrao?: string | null;
}): ReactNode {
  const client = useQueryClient();
  const consultaTipos = useTiposLeito();
  const consultaConvenios = useConvenios();

  const [setor, setSetor] = useState<string | null>(
    reserva?.setor_origem_id ?? setorPadrao ?? null,
  );
  const [atendimento, setAtendimento] = useState(reserva?.atendimento ?? '');
  const [nome, setNome] = useState(reserva?.nome_paciente ?? '');
  const [nascimento, setNascimento] = useState(reserva?.data_nascimento ?? '');
  // Nova reserva interna: M vem selecionado por padrão (fluxo atual do RF15).
  // Editando uma reserva Externa sem sexo informado, mantém vazio.
  const [sexo, setSexo] = useState<string | null>(reserva?.sexo ?? (reserva ? null : 'M'));
  const [tipoLeitoId, setTipoLeitoId] = useState<string | null>(reserva?.tipo_leito_id ?? null);
  const [convenioId, setConvenioId] = useState<string | null>(reserva?.convenio_id ?? null);
  const [medico, setMedico] = useState(reserva?.medico ?? '');
  const [isolamento, setIsolamento] = useState(reserva?.isolamento ?? '');
  const [observacao, setObservacao] = useState(reserva?.observacao ?? '');
  const [duplicidade, setDuplicidade] = useState<ErroDuplicidade | null>(null);

  const tipos = (consultaTipos.data ?? []).filter((t) => t.ativo);
  const convenios = (consultaConvenios.data ?? []).filter((c) => c.ativo);

  // Origem Externo (setor que não é solicitante): o NIR nem sempre conhece os
  // dados do paciente, então todos os campos do pedido ficam opcionais (RF15).
  const externo =
    setor !== null && setoresDisponiveis.find((s) => s.id === setor)?.solicitante === false;

  function escolherSetor(novo: string | null): void {
    setSetor(novo);
    if (novo !== null && setoresDisponiveis.find((s) => s.id === novo)?.solicitante === false) {
      setSexo(null);
    }
  }

  // Mapa id -> rótulo para o Base UI resolver o texto do Select.Value
  // (sem items ele exibe o valor cru, ex.: o UUID do registro).
  const itensSetor = Object.fromEntries(setoresDisponiveis.map((s) => [s.id, s.nome]));
  const itensTipo = Object.fromEntries((consultaTipos.data ?? []).map((t) => [t.id, t.descricao]));
  const itensConvenio = Object.fromEntries(
    (consultaConvenios.data ?? []).map((c) => [c.id, c.descricao]),
  );

  const salvar = useMutation({
    mutationFn: async (confirmarDuplicidade: boolean) => {
      const corpo = corpoDoFormulario(
        setor ?? '',
        atendimento,
        nome,
        nascimento,
        sexo,
        tipoLeitoId,
        convenioId,
        medico,
        isolamento,
        observacao,
        confirmarDuplicidade,
      );
      if (reserva) {
        return apiFetch(`/reservas/${reserva.id}`, {
          method: 'PATCH',
          body: JSON.stringify(corpo),
        });
      }
      return apiFetch('/reservas', { method: 'POST', body: JSON.stringify(corpo) });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservas'] });
      void client.invalidateQueries({ queryKey: ['leitos'] });
      toast.success(reserva ? 'Reserva atualizada.' : 'Reserva criada.');
      aoFechar(true);
    },
    onError: (excecao) => {
      if (excecao instanceof ErroApi && excecao.codigo === 'RESERVA_ABERTA_EXISTENTE' && !reserva) {
        const campos = excecao.campos as unknown as ErroDuplicidade | undefined;
        if (campos?.reservaId) {
          setDuplicidade({ reservaId: campos.reservaId, nomePaciente: campos.nomePaciente ?? '' });
          return;
        }
      }
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao salvar a reserva.');
    },
  });

  function enviar(evento: FormEvent): void {
    evento.preventDefault();
    if (!setor) {
      toast.error('Selecione o setor de origem (RF14).');
      return;
    }
    // Origem Externo: nada é obrigatório; quando informado, vale o formato.
    if (atendimento.trim() !== '' && !/^\d+$/.test(atendimento.trim())) {
      toast.error('O número do atendimento deve ser numérico (RF15).');
      return;
    }
    if (nascimento && new Date(`${nascimento}T12:00:00`) > new Date()) {
      toast.error('A data de nascimento não pode ser futura (RF15).');
      return;
    }
    if (!externo) {
      if (atendimento.trim() === '') {
        toast.error('O número do atendimento deve ser numérico (RF15).');
        return;
      }
      if (nome.trim() === '' || medico.trim() === '') {
        toast.error('Informe o nome do paciente e o médico responsável.');
        return;
      }
      if (!nascimento) {
        toast.error('A data de nascimento não pode ser futura (RF15).');
        return;
      }
      if (!sexo) {
        toast.error('Selecione o sexo.');
        return;
      }
      if (!tipoLeitoId || !convenioId) {
        toast.error('Selecione o tipo de leito e o convênio.');
        return;
      }
    }
    void salvar.mutateAsync(false);
  }

  return (
    <>
      <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar(false)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{reserva ? 'Editar reserva' : 'Nova reserva'}</DialogTitle>
            <DialogDescription>
              {reserva
                ? 'Os campos obrigatórios seguem o RF15; NIR pode editar reservas com leito definido (RN01).'
                : externo
                  ? 'Origem Externo: preencha somente o que souber; todos os campos são opcionais (RF15).'
                  : 'Campos obrigatórios do pedido de reserva (RF15).'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label>Setor de origem</Label>
              <Select value={setor} onValueChange={escolherSetor} items={itensSetor}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione o setor" />
                </SelectTrigger>
                <SelectContent>
                  {setoresDisponiveis.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="res-atendimento">Nº do atendimento</Label>
                <Input
                  id="res-atendimento"
                  required={!externo}
                  inputMode="numeric"
                  value={atendimento}
                  onChange={(e) => setAtendimento(e.target.value)}
                  placeholder="Somente números"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="res-nascimento">Nascimento</Label>
                <Input
                  id="res-nascimento"
                  required={!externo}
                  type="date"
                  value={nascimento}
                  onChange={(e) => setNascimento(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="res-nome">Nome do paciente</Label>
              <Input
                id="res-nome"
                required={!externo}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label>Sexo</Label>
                <Select
                  value={sexo}
                  onValueChange={(v) => setSexo(v ?? null)}
                  items={{ M: 'Masculino', F: 'Feminino' }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={externo ? 'Não informado' : 'Selecione o sexo'} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="M">Masculino</SelectItem>
                    <SelectItem value="F">Feminino</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="res-medico">Médico responsável</Label>
                <Input
                  id="res-medico"
                  required={!externo}
                  value={medico}
                  onChange={(e) => setMedico(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label>Tipo de leito</Label>
                <Select
                  value={tipoLeitoId}
                  onValueChange={(v) => setTipoLeitoId(v ?? null)}
                  items={itensTipo}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {tipos.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.descricao}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Convênio/acomodação</Label>
                <Select
                  value={convenioId}
                  onValueChange={(v) => setConvenioId(v ?? null)}
                  items={itensConvenio}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {convenios.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.descricao}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="res-isolamento">Isolamento (opcional)</Label>
              <Input
                id="res-isolamento"
                value={isolamento}
                onChange={(e) => setIsolamento(e.target.value)}
                placeholder="Ex.: Contato, Respiratório"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="res-observacao">Observação (opcional)</Label>
              <textarea
                id="res-observacao"
                className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => aoFechar(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvar.isPending}>
                {salvar.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={duplicidade !== null} onOpenChange={(v) => !v && setDuplicidade(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reserva aberta existente (RF15)</DialogTitle>
            <DialogDescription>
              Já existe reserva aberta para o atendimento {atendimento.trim()}
              {duplicidade?.nomePaciente ? ` do paciente ${duplicidade.nomePaciente}` : ''}. Deseja
              criar outra reserva mesmo assim?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDuplicidade(null)}>
              Não, revisar
            </Button>
            <Button
              disabled={salvar.isPending}
              onClick={() => {
                setDuplicidade(null);
                void salvar.mutateAsync(true);
              }}
            >
              Criar mesmo assim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

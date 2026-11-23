import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ErroApi } from '@/lib/api';
import { useSetores, useUsuarios, type Usuario } from '@/lib/dados';
import { PERFIS } from '@/lib/tipos';
import { useOficinas } from '@/lib/tickets';

interface CorpoUsuario {
  nome: string;
  email: string;
  perfil: string;
  setores: string[] | null;
  ativo: boolean;
  oficinaId: string | null;
}

function FormularioUsuario({
  aberto,
  aoFechar,
  usuario,
  setores,
}: {
  aberto: boolean;
  aoFechar: () => void;
  usuario: Usuario | null;
  setores: { id: string; nome: string }[];
}): ReactNode {
  const client = useQueryClient();
  const [nome, setNome] = useState(usuario?.nome ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [perfil, setPerfil] = useState(usuario?.perfil ?? 'SETOR');
  const [escolhidos, setEscolhidos] = useState<string[]>(usuario?.setores ?? []);
  const [ativo, setAtivo] = useState(usuario?.ativo ?? true);
  const [oficinaId, setOficinaId] = useState(usuario?.oficina_id ?? '');
  const oficinas = useOficinas();

  const salvar = useMutation({
    mutationFn: async () => {
      const corpo: CorpoUsuario = {
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        perfil,
        setores: perfil === 'SETOR' ? escolhidos : null,
        ativo,
        oficinaId: perfil === 'OFICINA' ? oficinaId || null : null,
      };
      if (usuario) {
        return apiFetch(`/usuarios/${usuario.id}`, {
          method: 'PATCH',
          body: JSON.stringify(corpo),
        });
      }
      return apiFetch<{ senhaProvisoria: string }>('/usuarios', {
        method: 'POST',
        body: JSON.stringify(corpo),
      });
    },
    onSuccess: (resultado) => {
      void client.invalidateQueries({ queryKey: ['usuarios'] });
      toast.success(usuario ? 'Usuário atualizado.' : 'Usuário criado.');
      if (!usuario && 'senhaProvisoria' in (resultado as object)) {
        const senha = (resultado as { senhaProvisoria: string }).senhaProvisoria;
        navigator.clipboard.writeText(senha).catch(() => {});
        toast.info(`Senha provisória: ${senha} (copiada para a área de transferência)`, {
          duration: 15000,
        });
      }
      aoFechar();
    },
    onError: (excecao) => {
      toast.error(
        excecao instanceof ErroApi
          ? excecao.codigo === 'EMAIL_EM_USO'
            ? 'Este e-mail já está em uso.'
            : excecao.mensagem
          : 'Falha ao salvar o usuário.',
      );
    },
  });

  async function enviar(evento: FormEvent): Promise<void> {
    evento.preventDefault();
    await salvar.mutateAsync();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{usuario ? 'Editar usuário' : 'Novo usuário'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="usuario-nome">Nome</Label>
            <Input
              id="usuario-nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="usuario-email">E-mail</Label>
            <Input
              id="usuario-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Perfil</Label>
            <Select
              value={perfil}
              onValueChange={(v) => setPerfil(v ?? 'SETOR')}
              items={Object.fromEntries(PERFIS.map((p) => [p.valor, p.rotulo]))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERFIS.map((p) => (
                  <SelectItem key={p.valor} value={p.valor}>
                    {p.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {perfil === 'OFICINA' && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="usuario-oficina">Oficina</Label>
              <select
                id="usuario-oficina"
                required
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={oficinaId}
                onChange={(e) => setOficinaId(e.target.value)}
              >
                <option value="">Escolha a oficina…</option>
                {(oficinas.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Esse login vê e fecha só os tickets encaminhados para esta oficina.
              </p>
            </div>
          )}
          {perfil === 'SETOR' && (
            <div className="flex flex-col gap-2">
              <Label>Setores de atuação</Label>
              {setores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={escolhidos.includes(s.id)}
                    onChange={(e) =>
                      setEscolhidos((atual) =>
                        e.target.checked ? [...atual, s.id] : atual.filter((x) => x !== s.id),
                      )
                    }
                  />
                  {s.nome}
                </label>
              ))}
              {setores.length === 0 && (
                <p className="text-sm text-muted-foreground">Cadastre setores primeiro.</p>
              )}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="size-4"
            />
            Ativo
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DialogoSenha({ senha, aoFechar }: { senha: string; aoFechar: () => void }): ReactNode {
  return (
    <Dialog open onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Senha provisória gerada</DialogTitle>
          <DialogDescription>
            Comunique a senha ao usuário. No próximo login ele será obrigado a trocá-la (RF03).
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded bg-muted px-3 py-2 font-mono text-sm">{senha}</code>
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigator.clipboard.writeText(senha).catch(() => {})}
          >
            <Copy className="size-4" />
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={aoFechar}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PaginaUsuarios(): ReactNode {
  const consulta = useUsuarios();
  const consultaSetores = useSetores();
  const oficinas = useOficinas();
  const client = useQueryClient();
  const [editando, setEditando] = useState<Usuario | null | 'novo'>(null);
  const [senhaGerada, setSenhaGerada] = useState<string | null>(null);

  const usuarios = consulta.data ?? [];
  const setores = consultaSetores.data ?? [];

  const redefinir = useMutation({
    mutationFn: async (usuarioId: string) =>
      apiFetch<{ senhaProvisoria: string }>(`/usuarios/${usuarioId}/senha`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: (resultado) => {
      void client.invalidateQueries({ queryKey: ['usuarios'] });
      setSenhaGerada(resultado.senhaProvisoria);
    },
    onError: (excecao) => {
      toast.error(excecao instanceof ErroApi ? excecao.mensagem : 'Falha ao redefinir a senha.');
    },
  });

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Usuários</h1>
          <p className="text-sm text-muted-foreground">
            Contas com perfil e, para SETOR, os setores de atuação (RF02).
          </p>
        </div>
        <Button onClick={() => setEditando('novo')}>
          <Plus className="size-4" />
          Novo usuário
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden md:table-cell">E-mail</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead className="hidden sm:table-cell">Setores</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {usuarios.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium hover:underline"
                      onClick={() => setEditando(u)}
                    >
                      {u.nome}
                    </button>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{u.email}</TableCell>
                  <TableCell>
                    {PERFIS.find((p) => p.valor === u.perfil)?.rotulo ?? u.perfil}
                    {u.oficina_id && (
                      <span className="block text-xs text-muted-foreground">
                        {oficinas.data?.find((o) => o.id === u.oficina_id)?.nome}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {u.setores.length > 0
                      ? u.setores
                          .map((id) => setores.find((s) => s.id === id)?.nome ?? '?')
                          .join(', ')
                      : '—'}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={u.ativo ? 'secondary' : 'outline'}>
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </Badge>
                      {u.trocar_senha && <Badge variant="outline">Troca pendente</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Gerar nova senha provisória (RF03)"
                      onClick={() => redefinir.mutate(u.id)}
                    >
                      <RotateCcw className="size-4" />
                      Redefinir senha
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {usuarios.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    Nenhum usuário além dos seeds.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {editando && (
        <FormularioUsuario
          aberto
          aoFechar={() => setEditando(null)}
          usuario={editando === 'novo' ? null : editando}
          setores={setores}
        />
      )}

      {senhaGerada && <DialogoSenha senha={senhaGerada} aoFechar={() => setSenhaGerada(null)} />}
    </div>
  );
}

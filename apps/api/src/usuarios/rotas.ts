import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';
import { hashSenha, senhaProvisoria } from '../auth/senhas';
import { PERFIS } from '../lib/perfis';

const CorpoUsuario = z.object({
  nome: z.string().trim().min(1),
  email: z.string().trim().toLowerCase().min(3),
  perfil: z.enum(PERFIS),
  oficinaId: z.string().uuid().nullable().optional(),
  setores: z.array(z.string().uuid()).nullable().optional(),
  ativo: z.boolean().nullable().optional(),
  senhaProvisoria: z.string().min(8).optional(),
});

const EntradaRedefinir = z.object({
  novaSenha: z.string().min(8).optional(),
});

export default async function registrarRotasUsuarios(app: FastifyInstance): Promise<void> {
  app.get('/usuarios', { preHandler: exigirAutenticacao }, async (req) => {
    const usuarioId = req.usuario?.id;
    if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
    return comContextoDoUsuario(usuarioId, async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const res = await c.query(`
        SELECT u.id, u.nome, u.email, u.perfil::text AS perfil, u.ativo, u.trocar_senha,
               u.oficina_id,
               u.criado_em,
               COALESCE(
                 json_agg(us.setor_id::text) FILTER (WHERE us.setor_id IS NOT NULL),
                 '[]'::json
               ) AS setores
        FROM app.usuario u
        LEFT JOIN app.usuario_setor us ON us.usuario_id = u.id
        GROUP BY u.id
        ORDER BY u.nome
      `);
      return res.rows;
    });
  });

  app.post('/usuarios', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoUsuario.parse(req.body);
    const usuarioId = req.usuario?.id;
    if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
    const senha = corpo.senhaProvisoria ?? senhaProvisoria();
    if (senha.length < 8) {
      throw new ErroApp('CAMPO_INVALIDO', 'A senha deve ter no mínimo 8 caracteres (RNF07)', 400);
    }
    const hash = await hashSenha(senha);
    return comContextoDoUsuario(usuarioId, async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const id = (await chamar(c, 'salvar_usuario', [
        null,
        corpo.nome,
        corpo.email,
        corpo.perfil,
        corpo.setores ?? null,
        corpo.ativo ?? null,
        hash,
        corpo.oficinaId ?? null,
      ])) as string;
      return { id, senhaProvisoria: senha };
    });
  });

  app.patch('/usuarios/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoUsuario.parse(req.body);
    const { id } = req.params as { id: string };
    const usuarioId = req.usuario?.id;
    if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
    const hash = corpo.senhaProvisoria ? await hashSenha(corpo.senhaProvisoria) : null;
    return comContextoDoUsuario(usuarioId, async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'salvar_usuario', [
        id,
        corpo.nome,
        corpo.email,
        corpo.perfil,
        corpo.setores ?? null,
        corpo.ativo ?? null,
        hash,
        corpo.oficinaId ?? null,
      ]);
      return { id };
    });
  });

  app.post('/usuarios/:id/senha', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaRedefinir.parse(req.body ?? {});
    const { id } = req.params as { id: string };
    const usuarioId = req.usuario?.id;
    if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
    const senha = corpo.novaSenha ?? senhaProvisoria();
    if (senha.length < 8) {
      throw new ErroApp('CAMPO_INVALIDO', 'A senha deve ter no mínimo 8 caracteres (RNF07)', 400);
    }
    return comContextoDoUsuario(usuarioId, async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'redefinir_senha_admin', [id, await hashSenha(senha)]);
      return { senhaProvisoria: senha };
    });
  });
}

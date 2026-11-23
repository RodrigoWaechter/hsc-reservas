import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/lib/auth';
import type { Perfil } from '@/lib/tipos';
import { Layout } from '@/componentes/layout';
import { PaginaLogin } from '@/paginas/login';
import { PaginaTrocarSenha } from '@/paginas/trocar-senha';
import { PaginaInicio } from '@/paginas/inicio';
import { PaginaPainel } from '@/paginas/painel';
import { PaginaConsultas } from '@/paginas/consultas';
import { PaginaHistorico } from '@/paginas/historico';
import { PaginaChecklists } from '@/paginas/checklists';
import { PaginaTV } from '@/paginas/tv';
import { PaginaReservas } from '@/paginas/reservas';
import { PaginaFila } from '@/paginas/fila';
import { PaginaVestir } from '@/paginas/vestir';
import { PaginaDemandas } from '@/paginas/demandas';
import { PaginaAlertas } from '@/paginas/alertas';
import { PaginaTickets } from '@/paginas/tickets';
import { PaginaColaboradoresManutencao } from '@/paginas/admin/colaboradores-manutencao';
import { PaginaSituacaoLeitos } from '@/paginas/situacao-leitos';
import { PaginaTvLeitos } from '@/paginas/tv-leitos';
import { PaginaCarrinho } from '@/paginas/carrinho';
import { ApenasTelaGrande } from '@/componentes/apenas-tela-grande';
import { PaginaSetores } from '@/paginas/admin/setores';
import { PaginaLeitos } from '@/paginas/admin/leitos';
import { PaginaUsuarios } from '@/paginas/admin/usuarios';
import { PaginaColaboradoras } from '@/paginas/admin/colaboradoras';
import { PaginaListas } from '@/paginas/admin/listas';
import { PaginaEtiquetas } from '@/paginas/admin/etiquetas';
import { PaginaMetas } from '@/paginas/admin/metas';

function Carregando(): ReactNode {
  return (
    <div className="flex h-screen items-center justify-center text-muted-foreground">
      Carregando...
    </div>
  );
}

function ExigirSessao(): ReactNode {
  const { usuario, trocarSenha, carregando } = useAuth();

  if (carregando) return <Carregando />;
  if (!usuario) return <Navigate to="/login" replace />;
  if (trocarSenha) return <Navigate to="/trocar-senha" replace />;
  return <Outlet />;
}

function ExigirPerfil({ perfis, children }: { perfis: Perfil[]; children?: ReactNode }): ReactNode {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (!perfis.includes(usuario.perfil)) return <Navigate to="/" replace />;
  return children ?? <Outlet />;
}

export function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<PaginaLogin />} />
        <Route path="/trocar-senha" element={<PaginaTrocarSenha />} />
        <Route element={<ExigirSessao />}>
          <Route
            path="/tv"
            element={
              <ApenasTelaGrande>
                <PaginaTV />
              </ApenasTelaGrande>
            }
          />
          <Route element={<Layout />}>
            <Route path="/" element={<PaginaInicio />} />
            <Route element={<ExigirPerfil perfis={['ADMIN', 'NIR']} />}>
              <Route path="/painel" element={<PaginaPainel />} />
              <Route path="/consultas" element={<PaginaConsultas />} />
              <Route path="/historico" element={<PaginaHistorico />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['SETOR']} />}>
              <Route path="/reservas" element={<PaginaReservas />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['NIR', 'ADMIN']} />}>
              <Route path="/fila" element={<PaginaFila />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['CAMAREIRA']} />}>
              <Route path="/vestir" element={<PaginaVestir />} />
              <Route path="/demandas" element={<PaginaDemandas />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['GESTAO_HIGIENIZACAO', 'NIR', 'ADMIN']} />}>
              {/* Camareira vê todos os leitos em Demandas › Todos os leitos. */}
              <Route path="/situacao-leitos" element={<PaginaSituacaoLeitos />} />
            </Route>
            <Route
              element={
                <ExigirPerfil perfis={['CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'NIR', 'ADMIN']} />
              }
            >
              <Route
                path="/tv/leitos"
                element={
                  <ApenasTelaGrande>
                    <PaginaTvLeitos />
                  </ApenasTelaGrande>
                }
              />
            </Route>
            <Route element={<ExigirPerfil perfis={['ADMIN', 'GESTAO_HIGIENIZACAO']} />}>
              <Route path="/cadastros/colaboradoras" element={<PaginaColaboradoras />} />
              <Route path="/metas" element={<PaginaMetas />} />
              <Route path="/checklists" element={<PaginaChecklists />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['HIGIENIZACAO']} />}>
              <Route path="/carrinho" element={<PaginaCarrinho />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['CAMAREIRA', 'HIGIENIZACAO']} />}>
              <Route path="/alertas" element={<PaginaAlertas />} />
            </Route>
            <Route
              element={
                <ExigirPerfil
                  perfis={['CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'OFICINA', 'NIR', 'ADMIN']}
                />
              }
            >
              <Route path="/tickets" element={<PaginaTickets />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['GESTAO_MANUTENCAO', 'ADMIN']} />}>
              <Route path="/manutencao/colaboradores" element={<PaginaColaboradoresManutencao />} />
            </Route>
            <Route element={<ExigirPerfil perfis={['ADMIN']} />}>
              <Route path="/cadastros/setores" element={<PaginaSetores />} />
              <Route path="/cadastros/leitos" element={<PaginaLeitos />} />
              <Route path="/cadastros/usuarios" element={<PaginaUsuarios />} />
              <Route path="/cadastros/listas" element={<PaginaListas />} />
              <Route path="/cadastros/etiquetas" element={<PaginaEtiquetas />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-center" richColors />
    </>
  );
}

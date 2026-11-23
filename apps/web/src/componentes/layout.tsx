import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { BedDouble, BellRing, Building2, ClipboardList, History, IdCard, LayoutGrid, ListChecks, ClipboardCheck, LogOut, Menu, MonitorPlay, QrCode, LayoutDashboard, Settings2, Timer, UserCog, Users, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { useInvalidacaoTempoReal } from '@/lib/dados';
import { useAlertas, useAvisoAlertasNovos } from '@/lib/alertas-demanda';
import { useTicketsPendentes } from '@/lib/tickets';
import { FaixaOffline } from '@/componentes/faixa-offline';
import { PERFIS } from '@/lib/tipos';

interface ItemNavegacao {
  para: string;
  rotulo: string;
  icone: typeof BedDouble;
  perfis: PerfilLista[];
  /** Modo TV: escondido em dispositivo móvel. */
  apenasTelaGrande?: boolean;
}

type PerfilLista =
  | 'ADMIN'
  | 'NIR'
  | 'SETOR'
  | 'CAMAREIRA'
  | 'HIGIENIZACAO'
  | 'GESTAO_HIGIENIZACAO'
  | 'GESTAO_MANUTENCAO'
  | 'OFICINA';

const ITENS: ItemNavegacao[] = [
  { para: '/', rotulo: 'Início', icone: LayoutGrid, perfis: ['ADMIN', 'NIR', 'SETOR', 'CAMAREIRA', 'HIGIENIZACAO', 'GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'OFICINA'] },
  { para: '/painel', rotulo: 'Painel de reservas', icone: ClipboardList, perfis: ['NIR', 'ADMIN'] },
  { para: '/consultas', rotulo: 'Consulta de leitos', icone: BedDouble, perfis: ['NIR', 'ADMIN'] },
  { para: '/historico', rotulo: 'Histórico', icone: History, perfis: ['NIR', 'ADMIN'] },
  { para: '/fila', rotulo: 'Fila de trabalho', icone: ListChecks, perfis: ['NIR', 'ADMIN'] },
  { para: '/reservas', rotulo: 'Minhas reservas', icone: ClipboardList, perfis: ['SETOR'] },
  { para: '/alertas', rotulo: 'Alertas', icone: BellRing, perfis: ['CAMAREIRA', 'HIGIENIZACAO'] },
  { para: '/demandas', rotulo: 'Demandas', icone: ClipboardList, perfis: ['CAMAREIRA'] },
  { para: '/vestir', rotulo: 'Vestir leito', icone: BedDouble, perfis: ['CAMAREIRA'] },
  { para: '/situacao-leitos', rotulo: 'Situação dos leitos', icone: ListChecks, perfis: ['GESTAO_HIGIENIZACAO', 'ADMIN'] },
  { para: '/tv/leitos', rotulo: 'Quadro de leitos', icone: LayoutDashboard, perfis: ['GESTAO_HIGIENIZACAO', 'ADMIN'], apenasTelaGrande: true },
  { para: '/carrinho', rotulo: 'Carrinho de higienização', icone: MonitorPlay, perfis: ['HIGIENIZACAO'] },
  { para: '/tickets', rotulo: 'Abrir ticket de manutenção', icone: Wrench, perfis: ['CAMAREIRA'] },
  { para: '/tickets', rotulo: 'Tickets de manutenção', icone: Wrench, perfis: ['GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'OFICINA', 'NIR', 'ADMIN'] },
  { para: '/manutencao/colaboradores', rotulo: 'Oficinas e colaboradores', icone: Users, perfis: ['GESTAO_MANUTENCAO', 'ADMIN'] },
  { para: '/cadastros/leitos', rotulo: 'Leitos', icone: BedDouble, perfis: ['ADMIN'] },
  { para: '/cadastros/setores', rotulo: 'Setores', icone: Building2, perfis: ['ADMIN'] },
  { para: '/cadastros/usuarios', rotulo: 'Usuários', icone: UserCog, perfis: ['ADMIN'] },
  { para: '/cadastros/colaboradoras', rotulo: 'Colaboradoras', icone: IdCard, perfis: ['ADMIN', 'GESTAO_HIGIENIZACAO'] },
  { para: '/metas', rotulo: 'Metas de tempo', icone: Timer, perfis: ['ADMIN', 'GESTAO_HIGIENIZACAO'] },
  { para: '/checklists', rotulo: 'Checklists', icone: ClipboardCheck, perfis: ['ADMIN', 'GESTAO_HIGIENIZACAO'] },
  { para: '/cadastros/listas', rotulo: 'Listas de apoio', icone: Settings2, perfis: ['ADMIN'] },
  { para: '/cadastros/etiquetas', rotulo: 'Etiquetas QR', icone: QrCode, perfis: ['ADMIN'] },
];

export function Layout(): ReactNode {
  const { usuario, sair } = useAuth();
  const navegar = useNavigate();
  const local = useLocation();
  const [menuAberto, setMenuAberto] = useState(false);

  useInvalidacaoTempoReal();
  // Alertas da camareira e do carrinho: contador no menu e som/aviso quando chega um novo.
  const { alertas } = useAlertas();
  useAvisoAlertasNovos(alertas);
  const qtdAlertas = alertas?.length ?? 0;
  const ticketsPendentes = useTicketsPendentes() ?? 0;

  if (!usuario) return null;

  const itens = ITENS.filter((item) => item.perfis.includes(usuario.perfil));

  const rotuloPerfil = PERFIS.find((p) => p.valor === usuario.perfil)?.rotulo ?? usuario.perfil;

  if (
    usuario.perfil === 'HIGIENIZACAO' &&
    (local.pathname === '/carrinho' || local.pathname === '/alertas')
  ) {
    return (
      <div className="min-h-screen bg-background">
        <FaixaOffline />
        <header className="flex items-center justify-between gap-2 border-b bg-card px-4 py-2">
          <nav className="flex items-center gap-1">
            <NavLink
              to="/carrinho"
              className={({ isActive }) =>
                cn(
                  'flex h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold',
                  isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                )
              }
            >
              <MonitorPlay className="size-4" />
              Carrinho
            </NavLink>
            <NavLink
              to="/alertas"
              className={({ isActive }) =>
                cn(
                  'flex h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold',
                  isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                )
              }
            >
              <BellRing className="size-4" />
              Alertas
              {qtdAlertas > 0 && (
                <span className="rounded-full bg-red-600 px-2 text-xs font-semibold text-white">
                  {qtdAlertas}
                </span>
              )}
            </NavLink>
          </nav>
          <div className="flex items-center gap-2">
            <p className="hidden text-xs text-muted-foreground sm:block">{usuario.nome}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                sair();
                navegar('/login');
              }}
            >
              <LogOut className="size-4" />
              Sair
            </Button>
          </div>
        </header>
        <main className="p-4">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r bg-card p-4 transition-transform lg:static lg:translate-x-0',
          menuAberto ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="font-semibold leading-tight">Hospital Santa Cruz</p>
            <p className="text-xs text-muted-foreground">Gestão de reservas de leito</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMenuAberto(false)}
            aria-label="Fechar menu"
          >
            <X className="size-4" />
          </Button>
        </div>
        <nav className="flex flex-col gap-1">
          {itens.map((item) => (
            <NavLink
              key={item.para}
              to={item.para}
              end={item.para === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
                  item.apenasTelaGrande && 'hidden lg:flex',
                  isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
                )
              }
              onClick={() => setMenuAberto(false)}
            >
              <item.icone className="size-4 shrink-0" />
              {item.rotulo}
              {item.para === '/alertas' && qtdAlertas > 0 && (
                <span className="ml-auto rounded-full bg-red-600 px-2 text-xs font-semibold text-white">
                  {qtdAlertas}
                </span>
              )}
              {item.para === '/tickets' && ticketsPendentes > 0 && (
                <span className="ml-auto rounded-full bg-red-600 px-2 text-xs font-semibold text-white">
                  {ticketsPendentes}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </aside>

      {menuAberto && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMenuAberto(false)}
          aria-hidden="true"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <FaixaOffline />
        <header className="flex items-center justify-between gap-4 border-b bg-card px-4 py-3">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMenuAberto(true)}
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </Button>
          <div className="min-w-0 text-right">
            <p className="truncate text-sm font-medium">{usuario.nome}</p>
            <p className="text-xs text-muted-foreground">{rotuloPerfil}</p>
          </div>
          {alertas !== undefined && (
            <Button
              variant={qtdAlertas > 0 ? 'default' : 'outline'}
              size="sm"
              className={cn(qtdAlertas > 0 && 'bg-red-600 hover:bg-red-700')}
              onClick={() => navegar('/alertas')}
              aria-label={`Alertas: ${qtdAlertas} em aberto`}
            >
              <BellRing className="size-4" />
              {qtdAlertas}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              sair();
              navegar('/login');
            }}
          >
            <LogOut className="size-4" />
            Sair
          </Button>
        </header>
        <main className="flex-1 overflow-x-hidden p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

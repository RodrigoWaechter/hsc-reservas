import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { BedDouble, ClipboardList, ListChecks, Building2, IdCard, Settings2, QrCode, MonitorPlay, UserCog, ChevronRight, Timer, LayoutDashboard, ClipboardCheck, BellRing } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { Perfil } from '@/lib/tipos';

interface Acesso {
  para: string;
  titulo: string;
  descricao: string;
  icone: typeof BedDouble;
  /** Modo TV: escondido em dispositivo móvel. */
  apenasTelaGrande?: boolean;
}

const ACESSOS: { perfis: Perfil[]; itens: Acesso[] }[] = [
  {
    perfis: ['ADMIN', 'NIR'],
    itens: [
      {
        para: '/painel',
        titulo: 'Painel de reservas',
        descricao: 'Pedidos, triagem e associação de leitos (M4)',
        icone: ClipboardList,
      },
      {
        para: '/fila',
        titulo: 'Fila de trabalho',
        descricao: 'Leitos a limpar e a vestir, com correções (RF32)',
        icone: ClipboardList,
      },
      {
        para: '/consultas',
        titulo: 'Consulta de leitos',
        descricao: 'Estado dos leitos por setor e ajuste manual (RF28/RF29)',
        icone: BedDouble,
      },
      {
        para: '/historico',
        titulo: 'Histórico',
        descricao: 'Reservas encerradas, linha do tempo e ações (RF30/RF42)',
        icone: ClipboardList,
      },
      {
        para: '/tv',
        titulo: 'Modo TV',
        descricao: 'Painel em tela cheia para exibição (RF21)',
        icone: MonitorPlay,
        apenasTelaGrande: true,
      },
    ],
  },
  {
    perfis: ['SETOR'],
    itens: [
      {
        para: '/reservas',
        titulo: 'Minhas reservas',
        descricao: 'Pedidos do seu setor com aviso de leito pronto (M4)',
        icone: ClipboardList,
      },
    ],
  },
  {
    perfis: ['CAMAREIRA'],
    itens: [
      {
        para: '/demandas',
        titulo: 'Demandas',
        descricao: 'Mande leitos para os carrinhos e assuma os que vai vestir',
        icone: BellRing,
      },
      {
        para: '/vestir',
        titulo: 'Vestir leito',
        descricao: 'Fila de vestir: inicie e finalize (RF35/RF36)',
        icone: BedDouble,
      },
      {
        para: '/situacao-leitos',
        titulo: 'Situação dos leitos',
        descricao: 'Acompanhe os leitos do Sujo ao Pronto',
        icone: ListChecks,
      },
    ],
  },
  {
    perfis: ['GESTAO_HIGIENIZACAO'],
    itens: [
      {
        para: '/situacao-leitos',
        titulo: 'Situação dos leitos',
        descricao: 'Leitos do Sujo ao Pronto, tempos e planilha de tempos',
        icone: ListChecks,
      },
      {
        para: '/tv/leitos',
        titulo: 'Quadro de leitos',
        descricao: 'Todos os leitos por setor, no monitor ou na TV',
        icone: LayoutDashboard,
        apenasTelaGrande: true,
      },
      {
        para: '/cadastros/colaboradoras',
        titulo: 'Colaboradoras',
        descricao: 'Higienizadoras e camareiras, com crachá',
        icone: IdCard,
      },
      {
        para: '/metas',
        titulo: 'Metas de tempo',
        descricao: 'Tempo de limpeza e de vestir por tipo de limpeza',
        icone: Timer,
      },
      {
        para: '/checklists',
        titulo: 'Checklists',
        descricao: 'Checklists preenchidos, com itens não conformes e de manutenção',
        icone: ClipboardCheck,
      },
    ],
  },
  {
    perfis: ['HIGIENIZACAO'],
    itens: [
      {
        para: '/carrinho',
        titulo: 'Carrinho de higienização',
        descricao: 'Quiosque: QR do crachá e do leito (RF38)',
        icone: MonitorPlay,
      },
    ],
  },
  {
    perfis: ['ADMIN'],
    itens: [
      { para: '/situacao-leitos', titulo: 'Situação dos leitos', descricao: 'Leitos do Sujo ao Pronto, tempos e planilha de tempos', icone: ListChecks },
      { para: '/tv/leitos', titulo: 'Quadro de leitos', descricao: 'Todos os leitos por setor, no monitor ou na TV', icone: LayoutDashboard, apenasTelaGrande: true },
      { para: '/cadastros/leitos', titulo: 'Leitos', descricao: 'Cadastro e QR por setor', icone: BedDouble },
      { para: '/cadastros/setores', titulo: 'Setores', descricao: 'Setores solicitantes', icone: Building2 },
      { para: '/cadastros/usuarios', titulo: 'Usuários', descricao: 'Contas e perfis de acesso', icone: UserCog },
      { para: '/cadastros/colaboradoras', titulo: 'Colaboradoras', descricao: 'Higienizadoras, camareiras e crachás', icone: IdCard },
      { para: '/metas', titulo: 'Metas de tempo', descricao: 'Tempo de limpeza e de vestir', icone: Timer },
      { para: '/checklists', titulo: 'Checklists', descricao: 'Checklists preenchidos pelas camareiras', icone: ClipboardCheck },
      { para: '/cadastros/listas', titulo: 'Listas de apoio', descricao: 'Tipos de leito e convênios', icone: Settings2 },
      { para: '/cadastros/etiquetas', titulo: 'Etiquetas QR', descricao: 'Etiquetas de leito e crachás (PDF)', icone: QrCode },
    ],
  },
];

export function PaginaInicio(): ReactNode {
  const { usuario } = useAuth();
  if (!usuario) return null;

  const itens = ACESSOS.filter((grupo) => grupo.perfis.includes(usuario.perfil)).flatMap(
    (grupo) => grupo.itens,
  );

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold">Olá, {usuario.nome}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Sistema de gestão de reservas de leito — escolha um acesso para começar.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {itens.map((item) => (
          <Link
            key={item.para}
            to={item.para}
            className={cn(
              'group flex items-center gap-3 rounded-lg border bg-card p-4 transition-colors hover:bg-accent',
              item.apenasTelaGrande && 'hidden lg:flex',
            )}
          >
            <item.icone className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.titulo}</p>
              <p className="truncate text-sm text-muted-foreground">{item.descricao}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </div>
  );
}

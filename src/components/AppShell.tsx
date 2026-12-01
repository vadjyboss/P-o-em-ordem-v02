import React, {useState} from 'react';
import {
  LayoutDashboard,
  Users,
  Package,
  ClipboardList,
  Factory,
  FileText,
  Truck,
  ClipboardCheck,
  BarChart3,
  Settings,
  Menu,
  X,
  LogOut,
  Wheat,
} from 'lucide-react';
import {ModuleId} from '../types/bakery';

export interface NavItemConfig {
  id: ModuleId;
  label: string;
  group: 'active' | 'planned' | 'system';
  implemented: boolean;
  icon: React.ComponentType<{className?: string}>;
}

export const NAV_MODULES: NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    group: 'active',
    implemented: true,
    icon: LayoutDashboard,
  },
  {
    id: 'clientes',
    label: 'Clientes',
    group: 'active',
    implemented: true,
    icon: Users,
  },
  {
    id: 'produtos',
    label: 'Produtos',
    group: 'active',
    implemented: true,
    icon: Package,
  },
  {
    id: 'encomendas',
    label: 'Encomendas',
    group: 'active',
    implemented: true,
    icon: ClipboardList,
  },
  {
    id: 'producao',
    label: 'Produção e contagem',
    group: 'active',
    implemented: true,
    icon: Factory,
  },
  {
    id: 'guias',
    label: 'Guias de remessa',
    group: 'active',
    implemented: true,
    icon: FileText,
  },
  {
    id: 'distribuicao',
    label: 'Distribuição',
    group: 'active',
    implemented: true,
    icon: Truck,
  },
  {
    id: 'conferencia',
    label: 'Conferência e devoluções',
    group: 'active',
    implemented: true,
    icon: ClipboardCheck,
  },
  {
    id: 'relatorios',
    label: 'Relatórios',
    group: 'system',
    implemented: true,
    icon: BarChart3,
  },
  {
    id: 'configuracoes',
    label: 'Configurações',
    group: 'system',
    implemented: true,
    icon: Settings,
  },
];

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  userDisplayName: string;
  userEmail: string;
  bakeryName?: string;
  onSignOut: () => void;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  activeModule,
  onSelectModule,
  userDisplayName,
  userEmail,
  bakeryName,
  onSignOut,
  primaryAction,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentModule =
    NAV_MODULES.find((m) => m.id === activeModule) ?? NAV_MODULES[0];

  const handleSelect = (id: ModuleId) => {
    onSelectModule(id);
    setMobileMenuOpen(false);
  };

  const renderNavGroup = (
    title: string,
    items: NavItemConfig[]
  ) => {
    if (items.length === 0) return null;
    return (
    <div className="mb-6">
      <p className="px-3 mb-2 text-xs font-medium text-[#6A5B50]">
        {title}
      </p>
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeModule === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#231A14] font-semibold border border-[#E5DFD5]'
                    : 'text-[#52453B] hover:bg-[#EAE4DA]/70 hover:text-[#231A14] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#9A4D16]' : 'text-[#6A5B50]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {!item.implemented && (
                  <span className="text-[11px] text-[#6A5B50]/80 shrink-0">
                    Previsto
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#F3EFE9] border-r border-[#E5DFD5]">
      <div className="px-5 py-5 border-b border-[#E5DFD5] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#231A14] text-[#F9F7F4] flex items-center justify-center shrink-0">
            <Wheat className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm tracking-tight text-[#231A14] whitespace-nowrap truncate">
              PÃO EM ORDEM
            </p>
            <p className="text-[11px] text-[#6A5B50] whitespace-nowrap truncate">
              {bakeryName?.trim() || 'Palácio do Pão · Operação'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#6A5B50] hover:text-[#231A14]"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Módulos">
        {renderNavGroup(
          'Operação Principal',
          NAV_MODULES.filter((m) => m.group === 'active')
        )}
        {renderNavGroup(
          'Fluxo Operacional (Fase 2+)',
          NAV_MODULES.filter((m) => m.group === 'planned')
        )}
        {renderNavGroup(
          'Análise e Sistema',
          NAV_MODULES.filter((m) => m.group === 'system')
        )}
      </nav>

      <div className="p-4 border-t border-[#E5DFD5] bg-[#EFE9E0]">
        <div className="mb-3 min-w-0">
          <p className="text-xs font-semibold text-[#231A14] truncate">
            {userDisplayName || 'Operador'}
          </p>
          <p className="text-[11px] text-[#6A5B50] truncate">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F9F7F4] text-xs font-medium text-[#231A14] flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-[#6A5B50]" />
          Terminar Sessão
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F9F7F4] flex print:block print:min-h-0 print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-[#231A14]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-50">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-[#F9F7F4]/95 backdrop-blur-sm border-b border-[#E5DFD5] px-4 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E5DFD5] bg-white text-[#231A14] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6A5B50] whitespace-nowrap">
                PÃO EM ORDEM
              </span>
              <span className="hidden sm:inline text-[#6A5B50]/60">/</span>
              <span className="font-display font-semibold text-[#231A14] truncate">
                {currentModule.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-[1360px] w-full mx-auto print:p-0 print:max-w-none print:m-0">
          {children}
        </main>
      </div>
    </div>
  );
}

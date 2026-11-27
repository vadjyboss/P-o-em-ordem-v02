import {ArrowLeft, Layers} from 'lucide-react';
import {ModuleId} from '../types/bakery';

interface ModuleRoadmapSpec {
  title: string;
  phase: string;
  purpose: string;
  dependencies: string[];
  plannedCapabilities: string[];
}

const ROADMAP_SPECS: Record<
  Exclude<
    ModuleId,
    | 'dashboard'
    | 'clientes'
    | 'produtos'
    | 'encomendas'
    | 'producao'
    | 'guias'
    | 'distribuicao'
  >,
  ModuleRoadmapSpec
> = {
  conferencia: {
    title: 'Conferência e devoluções',
    phase: 'Fase 6 — Fecho e Divergências',
    purpose:
      'Conferência final entre o encomendado, expedido e entregue no cliente, incluindo registo de devoluções, trocas e justificação de divergências.',
    dependencies: ['Guias de remessa', 'Distribuição'],
    plannedCapabilities: [
      'Registo estruturado de divergências e motivos',
      'Controlo de devoluções de produto e retorno de tabuleiros',
      'Alimentação automática dos alertas do Dashboard',
    ],
  },
  relatorios: {
    title: 'Relatórios',
    phase: 'Fase 7 — Análise Operacional',
    purpose:
      'Relatórios comparativos de encomendas vs. produção vs. entregas por período, cliente, rota e produto para apoio à decisão da gerência.',
    dependencies: ['Todos os módulos operacionais'],
    plannedCapabilities: [
      'Histórico de desvios e taxa de cumprimento por rota',
      'Volume faturado estimado por referência Primavera',
      'Exportação estruturada de dados operacionais',
    ],
  },
  configuracoes: {
    title: 'Configurações',
    phase: 'Fase 8 — Administração e Integração',
    purpose:
      'Gestão de parâmetros da padaria, horários de corte de encomendas, rotas padrão, perfis de utilizadores e regras de integração Primavera.',
    dependencies: ['Autenticação Firebase', 'Estrutura de Rotas'],
    plannedCapabilities: [
      'Definição de rotas, zonas e horários de corte',
      'Gestão de perfis de acesso (Administração, Produção, Distribuição)',
      'Parâmetros de exportação para ERP Primavera',
    ],
  },
};

interface PlannedModuleViewProps {
  moduleId: Exclude<
    ModuleId,
    | 'dashboard'
    | 'clientes'
    | 'produtos'
    | 'encomendas'
    | 'producao'
    | 'guias'
    | 'distribuicao'
  >;
  onBackToDashboard: () => void;
}

export function PlannedModuleView({
  moduleId,
  onBackToDashboard,
}: PlannedModuleViewProps) {
  const spec = ROADMAP_SPECS[moduleId];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-medium text-[#9A4D16] mb-1">{spec.phase}</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
          {spec.title}
        </h1>
        <p className="text-sm text-[#6A5B50] mt-2 leading-relaxed">
          {spec.purpose}
        </p>
      </div>

      <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-6">
        <div className="flex items-start gap-3 pb-5 border-b border-[#E5DFD5]">
          <Layers className="w-5 h-5 text-[#9A4D16] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-[#231A14]">
              Módulo previsto na arquitetura — aguardando validação da Etapa 1
            </h2>
            <p className="text-xs text-[#6A5B50] mt-1 leading-relaxed">
              Conforme o plano incremental do projeto, este módulo não é
              simulado nesta fase inicial para evitar funcionalidades parciais
              ou dados artificiais. Será construído após a validação do
              Dashboard, Clientes e Produtos.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <h3 className="text-xs font-semibold text-[#231A14] mb-2.5">
              Dependências já preparadas
            </h3>
            <ul className="space-y-2 text-sm text-[#6A5B50]">
              {spec.dependencies.map((dep) => (
                <li key={dep} className="flex items-start gap-2">
                  <span className="text-[#9A4D16] font-semibold">·</span>
                  <span>{dep}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#231A14] mb-2.5">
              Funcionalidades planeadas
            </h3>
            <ul className="space-y-2 text-sm text-[#6A5B50]">
              {spec.plannedCapabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <span className="text-[#9A4D16] font-semibold">·</span>
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E5DFD5]">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
            Voltar ao Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}

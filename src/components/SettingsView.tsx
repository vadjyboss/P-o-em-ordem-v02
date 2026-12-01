import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  Clock,
  Edit3,
  FileSpreadsheet,
  Plus,
  Route,
  Save,
  Search,
  Shield,
  Store,
  X,
} from 'lucide-react';
import {getTodayIsoDate} from '../data/capeVerdeSeed';
import {
  ALL_MODULE_IDS,
  BakerySettingsInput,
  BakerySettingsRecord,
  ClientRecord,
  CSV_DELIMITERS,
  EntityStatus,
  MODULE_LABELS,
  ModuleId,
  OPERATOR_ROLE_LABELS,
  OPERATOR_ROLES,
  OperatorProfileInput,
  OperatorProfileRecord,
  OperatorRole,
  ORDER_CUTOFF_MODE_LABELS,
  ORDER_CUTOFF_MODES,
  ORDER_SHIFT_LABELS,
  ProductRecord,
  RouteConfigInput,
  RouteConfigRecord,
  SettingsTab,
} from '../types/bakery';
import {
  buildPrimaveraPreviewCsvSample,
  DEFAULT_MODULES_BY_ROLE,
  deriveMissingRouteConfigsFromClients,
  evaluateOrderCutoffStatus,
  settingsRecordToInput,
} from '../utils/settings';
import {
  BLUEPRINT_CONSTRAINTS,
  ValidationErrors,
  validateBakerySettingsInput,
  validateOperatorProfileInput,
  validateRouteConfigInput,
} from '../utils/validation';

interface SettingsViewProps {
  settings: BakerySettingsRecord | null;
  routes: RouteConfigRecord[];
  profiles: OperatorProfileRecord[];
  clients: ClientRecord[];
  products: ProductRecord[];
  userDisplayName: string;
  userEmail: string;
  loading: boolean;
  onSaveSettings: (input: BakerySettingsInput) => Promise<void>;
  onCreateRoute: (input: RouteConfigInput) => Promise<void>;
  onUpdateRoute: (routeId: string, input: RouteConfigInput) => Promise<void>;
  onToggleRouteStatus: (route: RouteConfigRecord) => Promise<void>;
  onImportClientRoutes: () => Promise<number>;
  onCreateProfile: (input: OperatorProfileInput) => Promise<void>;
  onUpdateProfile: (
    profileId: string,
    input: OperatorProfileInput
  ) => Promise<void>;
  onToggleProfileStatus: (profile: OperatorProfileRecord) => Promise<void>;
  onNavigateToReports: () => void;
}

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'geral', label: 'Geral & Horários de Corte', icon: Store},
  {id: 'rotas', label: 'Rotas e Zonas', icon: Route},
  {id: 'perfis', label: 'Perfis de Acesso', icon: Shield},
  {id: 'primavera', label: 'Integração Primavera', icon: FileSpreadsheet},
];

export function SettingsView({
  settings,
  routes,
  profiles,
  clients,
  products,
  userDisplayName,
  userEmail,
  loading,
  onSaveSettings,
  onCreateRoute,
  onUpdateRoute,
  onToggleRouteStatus,
  onImportClientRoutes,
  onCreateProfile,
  onUpdateProfile,
  onToggleProfileStatus,
  onNavigateToReports,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('geral');

  // Form state for General + Cutoff + Primavera settings
  const [formState, setFormState] = useState<BakerySettingsInput>(() =>
    settingsRecordToInput(settings, userDisplayName)
  );
  const [settingsErrors, setSettingsErrors] = useState<
    ValidationErrors<BakerySettingsInput>
  >({});
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setFormState(settingsRecordToInput(settings, userDisplayName));
    setSettingsErrors({});
  }, [settings, userDisplayName]);

  // Routes filter & modal state
  const [routeSearch, setRouteSearch] = useState('');
  const [routeStatusFilter, setRouteStatusFilter] = useState<
    'todos' | EntityStatus
  >('todos');
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<RouteConfigRecord | null>(
    null
  );
  const [importingRoutes, setImportingRoutes] = useState(false);

  // Profiles filter & modal state
  const [profileSearch, setProfileSearch] = useState('');
  const [profileRoleFilter, setProfileRoleFilter] = useState<
    'todos' | OperatorRole
  >('todos');
  const [profileStatusFilter, setProfileStatusFilter] = useState<
    'todos' | EntityStatus
  >('todos');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] =
    useState<OperatorProfileRecord | null>(null);

  const todayIso = getTodayIsoDate();

  const missingClientRoutes = useMemo(
    () => deriveMissingRouteConfigsFromClients(clients, routes),
    [clients, routes]
  );

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    return routes.filter((r) => {
      if (routeStatusFilter !== 'todos' && r.status !== routeStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.zone.toLowerCase().includes(q) ||
        r.vehicleOrTeam.toLowerCase().includes(q)
      );
    });
  }, [routes, routeSearch, routeStatusFilter]);

  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    return profiles.filter((p) => {
      if (profileRoleFilter !== 'todos' && p.role !== profileRoleFilter) {
        return false;
      }
      if (profileStatusFilter !== 'todos' && p.status !== profileStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        OPERATOR_ROLE_LABELS[p.role].toLowerCase().includes(q)
      );
    });
  }, [profiles, profileSearch, profileRoleFilter, profileStatusFilter]);

  const morningCutoffToday = useMemo(
    () => evaluateOrderCutoffStatus(todayIso, 'manha', formState),
    [todayIso, formState]
  );

  const afternoonCutoffToday = useMemo(
    () => evaluateOrderCutoffStatus(todayIso, 'tarde', formState),
    [todayIso, formState]
  );

  const primaveraPreview = useMemo(
    () => buildPrimaveraPreviewCsvSample(formState, products[0] ?? null),
    [formState, products]
  );

  const activeRoutesCount = routes.filter((r) => r.status === 'ativo').length;
  const activeProfilesCount = profiles.filter(
    (p) => p.status === 'ativo'
  ).length;

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateBakerySettingsInput(formState);
    setSettingsErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      if (
        errs.primaveraCompanyCode ||
        errs.primaveraOrderSeries ||
        errs.primaveraDeliverySeries ||
        errs.primaveraReturnSeries ||
        errs.primaveraDefaultVatRate
      ) {
        setActiveTab('primavera');
      } else {
        setActiveTab('geral');
      }
      return;
    }

    setSavingSettings(true);
    try {
      await onSaveSettings(formState);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleImportRoutesClick = async () => {
    setImportingRoutes(true);
    try {
      await onImportClientRoutes();
    } finally {
      setImportingRoutes(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({length: 4}).map((_, i) => (
            <div
              key={i}
              className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-96 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Configurações do Sistema
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            Parâmetros da padaria, horários de corte de encomendas, rotas padrão,
            perfis de acesso e regras de exportação ERP Primavera.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'rotas' && (
            <button
              type="button"
              onClick={() => {
                setEditingRoute(null);
                setRouteModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nova Rota
            </button>
          )}
          {activeTab === 'perfis' && (
            <button
              type="button"
              onClick={() => {
                setEditingProfile(null);
                setProfileModalOpen(true);
              }}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Novo Perfil
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
          <p className="text-xs font-medium text-[#6A5B50]">
            Cortes de Encomendas
          </p>
          <p className="mt-2 font-mono text-xl font-bold text-[#231A14] tabular-nums">
            {formState.morningOrderCutoff} / {formState.afternoonOrderCutoff}
          </p>
          <p className="mt-1 text-xs text-[#6A5B50]">
            Manhã (véspera) · Tarde (próprio dia)
          </p>
        </div>

        <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
          <p className="text-xs font-medium text-[#6A5B50]">Rotas Ativas</p>
          <p className="mt-2 font-mono text-xl font-bold text-[#231A14] tabular-nums">
            {activeRoutesCount}{' '}
            <span className="text-sm font-normal text-[#6A5B50]">
              / {routes.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#6A5B50]">
            {missingClientRoutes.length > 0
              ? `${missingClientRoutes.length} por importar de clientes`
              : 'Sincronizadas com clientes'}
          </p>
        </div>

        <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
          <p className="text-xs font-medium text-[#6A5B50]">
            Perfis Operacionais
          </p>
          <p className="mt-2 font-mono text-xl font-bold text-[#231A14] tabular-nums">
            {activeProfilesCount}{' '}
            <span className="text-sm font-normal text-[#6A5B50]">
              / {profiles.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#6A5B50]">
            Administração · Produção · Logística
          </p>
        </div>

        <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
          <p className="text-xs font-medium text-[#6A5B50]">
            ERP Primavera ({formState.primaveraCompanyCode})
          </p>
          <p className="mt-2 font-mono text-xl font-bold text-[#231A14] tabular-nums">
            IVA {formState.primaveraDefaultVatRate}%
          </p>
          <p className="mt-1 text-xs text-[#6A5B50]">
            Séries {formState.primaveraOrderSeries} /{' '}
            {formState.primaveraDeliverySeries} /{' '}
            {formState.primaveraReturnSeries}
          </p>
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#EFE9E0] border border-[#E5DFD5] rounded-xl overflow-x-auto">
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-white text-[#231A14] shadow-sm'
                  : 'text-[#6A5B50] hover:text-[#231A14]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-[#9A4D16]' : 'text-[#6A5B50]'
                }`}
              />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Geral & Horários de Corte */}
      {activeTab === 'geral' && (
        <form onSubmit={handleSaveSettingsSubmit} className="space-y-6">
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5DFD5]">
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Identidade da Padaria & Operação Padrão
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Dados institucionais utilizados nos documentos operacionais e
                  relatórios.
                </p>
              </div>
              <span className="text-xs font-mono text-[#6A5B50] whitespace-nowrap">
                Moeda: CVE · Conta: {userEmail || 'Sessão ativa'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Nome Comercial da Padaria *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.bakeryNameMax}
                  value={formState.bakeryName}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      bakeryName: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.bakeryName && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.bakeryName}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  NIF Comercial (9 dígitos, opcional)
                </label>
                <input
                  type="text"
                  maxLength={9}
                  value={formState.tradeNif}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      tradeNif: e.target.value,
                    }))
                  }
                  placeholder="Ex: 210998877"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.tradeNif && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.tradeNif}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Telefone / Contacto Geral *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.phoneMax}
                  value={formState.phone}
                  onChange={(e) =>
                    setFormState((prev) => ({...prev, phone: e.target.value}))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.phone && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.phone}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Email Institucional (opcional)
                </label>
                <input
                  type="email"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.emailMax}
                  value={formState.email}
                  onChange={(e) =>
                    setFormState((prev) => ({...prev, email: e.target.value}))
                  }
                  placeholder="operacoes@palaciodopao.cv"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.email && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.email}
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Morada da Unidade Central *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.addressMax}
                  value={formState.address}
                  onChange={(e) =>
                    setFormState((prev) => ({...prev, address: e.target.value}))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.address && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.address}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Responsável / Operador Padrão *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.operatorMax}
                  value={formState.defaultOperatorName}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      defaultOperatorName: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.defaultOperatorName && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.defaultOperatorName}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Turno Padrão de Encomendas
                </label>
                <select
                  value={formState.defaultShift}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      defaultShift:
                        e.target.value === 'tarde' ? 'tarde' : 'manha',
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                >
                  <option value="manha">{ORDER_SHIFT_LABELS.manha}</option>
                  <option value="tarde">{ORDER_SHIFT_LABELS.tarde}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Order Cutoff Rules */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Horários de Corte de Encomendas
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Define os limites horários para receção de encomendas por
                  turno antes da consolidação da produção.
                </p>
              </div>
              <Clock className="w-4 h-4 text-[#9A4D16] shrink-0 mt-1" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Corte Turno Manhã (véspera, HH:MM) *
                </label>
                <input
                  type="time"
                  value={formState.morningOrderCutoff}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      morningOrderCutoff: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.morningOrderCutoff && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.morningOrderCutoff}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Corte Turno Tarde (próprio dia, HH:MM) *
                </label>
                <input
                  type="time"
                  value={formState.afternoonOrderCutoff}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      afternoonOrderCutoff: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.afternoonOrderCutoff && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.afternoonOrderCutoff}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Comportamento Pós-Corte
                </label>
                <select
                  value={formState.cutoffMode}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      cutoffMode: e.target
                        .value as BakerySettingsInput['cutoffMode'],
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                >
                  {ORDER_CUTOFF_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {ORDER_CUTOFF_MODE_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Notas Operacionais de Horário de Corte
                </label>
                <textarea
                  rows={2}
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.cutoffNotesMax}
                  value={formState.cutoffNotes}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      cutoffNotes: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#E5DFD5] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-semibold text-[#231A14]">
                  Estado atual para encomendas de hoje ({todayIso} · Manhã)
                </p>
                <p
                  className={`mt-1 ${
                    morningCutoffToday.isPastCutoff
                      ? 'text-[#B45309] font-medium'
                      : 'text-[#15803D]'
                  }`}
                >
                  {morningCutoffToday.message}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#231A14]">
                  Estado atual para encomendas de hoje ({todayIso} · Tarde)
                </p>
                <p
                  className={`mt-1 ${
                    afternoonCutoffToday.isPastCutoff
                      ? 'text-[#B45309] font-medium'
                      : 'text-[#15803D]'
                  }`}
                >
                  {afternoonCutoffToday.message}
                </p>
              </div>
            </div>
          </div>

          {/* Save bar & Audit Trail */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#6A5B50]">
              {settings
                ? `${settings.auditTrail.length} registo(s) de auditoria guardados no Firestore.`
                : 'Ainda sem registo personalizado — os valores atuais usam a configuração base da padaria.'}
            </p>
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7F3E10] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings
                ? 'A guardar configurações...'
                : 'Guardar Configurações Gerais'}
            </button>
          </div>

          {settings && settings.auditTrail.length > 0 && (
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-5">
              <h3 className="text-xs font-semibold text-[#231A14] mb-3">
                Histórico Auditado de Alterações
              </h3>
              <ul className="space-y-1.5 text-xs text-[#6A5B50] font-mono">
                {[...settings.auditTrail].reverse().map((item, idx) => (
                  <li key={`${item}-${idx}`} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: Rotas e Zonas */}
      {activeTab === 'rotas' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={routeSearch}
                  onChange={(e) => setRouteSearch(e.target.value)}
                  placeholder="Pesquisar rota, código, zona ou viatura..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
              </div>

              <select
                value={routeStatusFilter}
                onChange={(e) =>
                  setRouteStatusFilter(
                    e.target.value as 'todos' | EntityStatus
                  )
                }
                className="min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todos">Todos os estados</option>
                <option value="ativo">Ativas</option>
                <option value="inativo">Inativas</option>
              </select>
            </div>

            {missingClientRoutes.length > 0 && (
              <button
                type="button"
                disabled={importingRoutes}
                onClick={handleImportRoutesClick}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#F9F7F4] hover:bg-[#EFE9E0] text-xs font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Route className="w-4 h-4 text-[#9A4D16]" />
                {importingRoutes
                  ? 'A importar rotas...'
                  : `Importar ${missingClientRoutes.length} rota(s) dos clientes`}
              </button>
            )}
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            {filteredRoutes.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-[#231A14]">
                  {routes.length === 0
                    ? 'Ainda não existem rotas configuradas nesta conta.'
                    : 'Nenhuma rota corresponde aos filtros aplicados.'}
                </p>
                <p className="text-xs text-[#6A5B50] max-w-md mx-auto">
                  {routes.length === 0
                    ? 'Crie uma rota operacional ou importe automaticamente as rotas já atribuídas aos clientes.'
                    : 'Ajuste o termo de pesquisa ou o filtro de estado.'}
                </p>
                {routes.length === 0 && (
                  <div className="flex items-center justify-center gap-2.5 pt-2">
                    {missingClientRoutes.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportRoutesClick}
                        disabled={importingRoutes}
                        className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer"
                      >
                        Importar rotas dos clientes ({missingClientRoutes.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoute(null);
                        setRouteModalOpen(true);
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-xs font-medium cursor-pointer"
                    >
                      Criar primeira rota
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-semibold text-[#6A5B50]">
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Rota</th>
                      <th className="py-3 px-4">Zona</th>
                      <th className="py-3 px-4">Turno</th>
                      <th className="py-3 px-4">Corte</th>
                      <th className="py-3 px-4">Viatura / Equipa</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9E0] text-sm">
                    {filteredRoutes.map((route) => (
                      <tr
                        key={route.id}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#231A14] whitespace-nowrap">
                          {route.code}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#231A14]">
                          {route.name}
                        </td>
                        <td className="py-3 px-4 text-[#52453B]">
                          {route.zone}
                        </td>
                        <td className="py-3 px-4 text-[#52453B] whitespace-nowrap">
                          {ORDER_SHIFT_LABELS[route.defaultShift]}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#231A14] tabular-nums whitespace-nowrap">
                          {route.cutoffTime || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50]">
                          {route.vehicleOrTeam || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              route.status === 'ativo'
                                ? 'text-[#15803D]'
                                : 'text-[#6A5B50]'
                            }`}
                          >
                            {route.status === 'ativo' ? 'Ativa' : 'Inativa'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRoute(route);
                                setRouteModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#6A5B50]" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleRouteStatus(route)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#52453B] cursor-pointer"
                            >
                              {route.status === 'ativo'
                                ? 'Desativar'
                                : 'Ativar'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Perfis de Acesso */}
      {activeTab === 'perfis' && (
        <div className="space-y-4">
          {/* Role permissions summary */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-5">
            <h2 className="text-sm font-semibold text-[#231A14] mb-3">
              Matriz Padrão de Papéis Operacionais
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
              {OPERATOR_ROLES.map((role) => (
                <div
                  key={role}
                  className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-1"
                >
                  <p className="font-semibold text-[#231A14]">
                    {OPERATOR_ROLE_LABELS[role]}
                  </p>
                  <p className="text-[#6A5B50] leading-relaxed">
                    {DEFAULT_MODULES_BY_ROLE[role]
                      .map((m) => MODULE_LABELS[m])
                      .join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={profileSearch}
                onChange={(e) => setProfileSearch(e.target.value)}
                placeholder="Pesquisar operador, código ou email..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>

            <select
              value={profileRoleFilter}
              onChange={(e) =>
                setProfileRoleFilter(e.target.value as 'todos' | OperatorRole)
              }
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
            >
              <option value="todos">Todos os papéis</option>
              {OPERATOR_ROLES.map((role) => (
                <option key={role} value={role}>
                  {OPERATOR_ROLE_LABELS[role]}
                </option>
              ))}
            </select>

            <select
              value={profileStatusFilter}
              onChange={(e) =>
                setProfileStatusFilter(
                  e.target.value as 'todos' | EntityStatus
                )
              }
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
            >
              <option value="todos">Todos os estados</option>
              <option value="ativo">Ativos</option>
              <option value="inativo">Inativos</option>
            </select>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            {filteredProfiles.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-[#231A14]">
                  {profiles.length === 0
                    ? 'Nenhum perfil de operador registado.'
                    : 'Nenhum perfil corresponde aos filtros selecionados.'}
                </p>
                <p className="text-xs text-[#6A5B50] max-w-md mx-auto">
                  Registe os responsáveis de Administração, Produção, Expedição,
                  Distribuição e Conferência e defina os módulos autorizados.
                </p>
                {profiles.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setProfileModalOpen(true);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-xs font-medium cursor-pointer"
                  >
                    Criar primeiro perfil
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-semibold text-[#6A5B50]">
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Operador</th>
                      <th className="py-3 px-4">Papel</th>
                      <th className="py-3 px-4">Módulos Autorizados</th>
                      <th className="py-3 px-4">Rota Padrão</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9E0] text-sm">
                    {filteredProfiles.map((profile) => (
                      <tr
                        key={profile.id}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#231A14] whitespace-nowrap">
                          {profile.code}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#231A14]">
                            {profile.name}
                          </p>
                          {profile.email && (
                            <p className="text-xs text-[#6A5B50]">
                              {profile.email}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#231A14] whitespace-nowrap">
                          {OPERATOR_ROLE_LABELS[profile.role]}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50] max-w-xs">
                          <span className="font-mono text-[#231A14] tabular-nums">
                            {profile.allowedModules.length}
                          </span>{' '}
                          ·{' '}
                          {profile.allowedModules
                            .map((m) => MODULE_LABELS[m])
                            .join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#52453B]">
                          {profile.defaultRoute || 'Todas'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              profile.status === 'ativo'
                                ? 'text-[#15803D]'
                                : 'text-[#6A5B50]'
                            }`}
                          >
                            {profile.status === 'ativo' ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProfile(profile);
                                setProfileModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#6A5B50]" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleProfileStatus(profile)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#52453B] cursor-pointer"
                            >
                              {profile.status === 'ativo'
                                ? 'Desativar'
                                : 'Ativar'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Integração Primavera */}
      {activeTab === 'primavera' && (
        <form onSubmit={handleSaveSettingsSubmit} className="space-y-6">
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5DFD5]">
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Parâmetros de Exportação para ERP Primavera
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Estes parâmetros governam o formato CSV exportado pelo módulo
                  de Relatórios para importação assistida no Primavera.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToReports}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer whitespace-nowrap shrink-0"
              >
                Abrir Relatórios Primavera
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Código Empresa Primavera *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.primaveraCompanyMax}
                  value={formState.primaveraCompanyCode}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraCompanyCode: e.target.value.toUpperCase(),
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.primaveraCompanyCode && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.primaveraCompanyCode}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Taxa IVA Padrão (%) *
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={BLUEPRINT_CONSTRAINTS.settings.maxVatRate}
                  value={formState.primaveraDefaultVatRate}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraDefaultVatRate: Number(e.target.value),
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] tabular-nums focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.primaveraDefaultVatRate && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.primaveraDefaultVatRate}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Delimitador CSV Primavera
                </label>
                <select
                  value={formState.primaveraCsvDelimiter}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraCsvDelimiter: CSV_DELIMITERS.includes(
                        e.target.value as ';' | ','
                      )
                        ? (e.target.value as ';' | ',')
                        : ';',
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                >
                  <option value=";">Ponto e vírgula (;) — Excel PT/CV</option>
                  <option value=",">Vírgula (,) — Padrão internacional</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Série Encomendas *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.primaveraSeriesMax}
                  value={formState.primaveraOrderSeries}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraOrderSeries: e.target.value.toUpperCase(),
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.primaveraOrderSeries && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.primaveraOrderSeries}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Série Guias de Remessa *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.primaveraSeriesMax}
                  value={formState.primaveraDeliverySeries}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraDeliverySeries: e.target.value.toUpperCase(),
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.primaveraDeliverySeries && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.primaveraDeliverySeries}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Série Devoluções *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.settings.primaveraSeriesMax}
                  value={formState.primaveraReturnSeries}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      primaveraReturnSeries: e.target.value.toUpperCase(),
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
                {settingsErrors.primaveraReturnSeries && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {settingsErrors.primaveraReturnSeries}
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#231A14] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={formState.primaveraIncludeTestDataDefault}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    primaveraIncludeTestDataDefault: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#9A4D16]"
              />
              Incluir registos marcados como dados de teste por omissão nos
              relatórios Primavera
            </label>

            <div className="pt-4 border-t border-[#E5DFD5] space-y-2">
              <p className="text-xs font-semibold text-[#231A14]">
                Pré-visualização do Ficheiro CSV Primavera
              </p>
              <pre className="p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] font-mono text-xs text-[#231A14] overflow-x-auto leading-relaxed">
                {primaveraPreview}
              </pre>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7F3E10] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings
                ? 'A guardar parâmetros...'
                : 'Guardar Regras Primavera'}
            </button>
          </div>
        </form>
      )}

      {/* Modal: Criar / Editar Rota */}
      {routeModalOpen && (
        <RouteConfigModal
          editingRoute={editingRoute}
          existingRoutes={routes}
          onClose={() => {
            setRouteModalOpen(false);
            setEditingRoute(null);
          }}
          onSubmit={async (input) => {
            if (editingRoute) {
              await onUpdateRoute(editingRoute.id, input);
            } else {
              await onCreateRoute(input);
            }
            setRouteModalOpen(false);
            setEditingRoute(null);
          }}
        />
      )}

      {/* Modal: Criar / Editar Perfil */}
      {profileModalOpen && (
        <OperatorProfileModal
          editingProfile={editingProfile}
          existingProfiles={profiles}
          routes={routes}
          onClose={() => {
            setProfileModalOpen(false);
            setEditingProfile(null);
          }}
          onSubmit={async (input) => {
            if (editingProfile) {
              await onUpdateProfile(editingProfile.id, input);
            } else {
              await onCreateProfile(input);
            }
            setProfileModalOpen(false);
            setEditingProfile(null);
          }}
        />
      )}
    </div>
  );
}

function RouteConfigModal({
  editingRoute,
  existingRoutes,
  onClose,
  onSubmit,
}: {
  editingRoute: RouteConfigRecord | null;
  existingRoutes: RouteConfigRecord[];
  onClose: () => void;
  onSubmit: (input: RouteConfigInput) => Promise<void>;
}) {
  const [form, setForm] = useState<RouteConfigInput>(() =>
    editingRoute
      ? {
          code: editingRoute.code,
          name: editingRoute.name,
          zone: editingRoute.zone,
          defaultShift: editingRoute.defaultShift,
          cutoffTime: editingRoute.cutoffTime,
          vehicleOrTeam: editingRoute.vehicleOrTeam,
          notes: editingRoute.notes,
          status: editingRoute.status,
        }
      : {
          code: `RT-${String(existingRoutes.length + 1).padStart(2, '0')}`,
          name: '',
          zone: '',
          defaultShift: 'manha',
          cutoffTime: '06:30',
          vehicleOrTeam: '',
          notes: '',
          status: 'ativo',
        }
  );
  const [errors, setErrors] = useState<ValidationErrors<RouteConfigInput>>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateRouteConfigInput(form, existingRoutes, editingRoute?.id);
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    setSubmitting(true);
    try {
      await onSubmit(form);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#231A14]/45">
      <div className="bg-white border border-[#E5DFD5] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#E5DFD5] pb-3">
          <h3 className="text-base font-bold text-[#231A14]">
            {editingRoute ? `Editar Rota · ${editingRoute.code}` : 'Nova Rota Operacional'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Código *
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.routeConfig.codeMax}
                value={form.code}
                onChange={(e) =>
                  setForm((p) => ({...p, code: e.target.value.toUpperCase()}))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.code && (
                <p className="mt-1 text-xs text-[#B91C1C]">{errors.code}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Estado
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    status: e.target.value === 'inativo' ? 'inativo' : 'ativo',
                  }))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="ativo">Ativa</option>
                <option value="inativo">Inativa</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#231A14] mb-1">
              Nome da Rota *
            </label>
            <input
              type="text"
              maxLength={BLUEPRINT_CONSTRAINTS.routeConfig.nameMax}
              value={form.name}
              onChange={(e) => setForm((p) => ({...p, name: e.target.value}))}
              placeholder="Ex: Rota 01 - Plateau / Centro"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-[#B91C1C]">{errors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Zona Abrangida *
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.routeConfig.zoneMax}
                value={form.zone}
                onChange={(e) => setForm((p) => ({...p, zone: e.target.value}))}
                placeholder="Ex: Plateau, Fazenda"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.zone && (
                <p className="mt-1 text-xs text-[#B91C1C]">{errors.zone}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Turno Preferencial
              </label>
              <select
                value={form.defaultShift}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    defaultShift:
                      e.target.value === 'tarde' ? 'tarde' : 'manha',
                  }))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="manha">{ORDER_SHIFT_LABELS.manha}</option>
                <option value="tarde">{ORDER_SHIFT_LABELS.tarde}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Hora Limite Saída / Corte (HH:MM)
              </label>
              <input
                type="time"
                value={form.cutoffTime}
                onChange={(e) =>
                  setForm((p) => ({...p, cutoffTime: e.target.value}))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.cutoffTime && (
                <p className="mt-1 text-xs text-[#B91C1C]">
                  {errors.cutoffTime}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Viatura / Equipa Associada
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.routeConfig.vehicleMax}
                value={form.vehicleOrTeam}
                onChange={(e) =>
                  setForm((p) => ({...p, vehicleOrTeam: e.target.value}))
                }
                placeholder="Ex: Carrinha 01 · Carlos"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#231A14] mb-1">
              Notas Operacionais
            </label>
            <textarea
              rows={2}
              maxLength={BLUEPRINT_CONSTRAINTS.routeConfig.notesMax}
              value={form.notes}
              onChange={(e) => setForm((p) => ({...p, notes: e.target.value}))}
              className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DFD5]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'A guardar...'
                : editingRoute
                  ? 'Guardar Alterações'
                  : 'Criar Rota'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function OperatorProfileModal({
  editingProfile,
  existingProfiles,
  routes,
  onClose,
  onSubmit,
}: {
  editingProfile: OperatorProfileRecord | null;
  existingProfiles: OperatorProfileRecord[];
  routes: RouteConfigRecord[];
  onClose: () => void;
  onSubmit: (input: OperatorProfileInput) => Promise<void>;
}) {
  const [form, setForm] = useState<OperatorProfileInput>(() =>
    editingProfile
      ? {
          code: editingProfile.code,
          name: editingProfile.name,
          email: editingProfile.email,
          role: editingProfile.role,
          allowedModules: editingProfile.allowedModules,
          defaultRoute: editingProfile.defaultRoute,
          notes: editingProfile.notes,
          status: editingProfile.status,
        }
      : {
          code: `OP-${String(existingProfiles.length + 1).padStart(2, '0')}`,
          name: '',
          email: '',
          role: 'distribuicao',
          allowedModules: DEFAULT_MODULES_BY_ROLE.distribuicao,
          defaultRoute: '',
          notes: '',
          status: 'ativo',
        }
  );
  const [errors, setErrors] = useState<ValidationErrors<OperatorProfileInput>>(
    {}
  );
  const [submitting, setSubmitting] = useState(false);

  const handleRoleChange = (nextRole: OperatorRole) => {
    setForm((prev) => ({
      ...prev,
      role: nextRole,
      allowedModules: DEFAULT_MODULES_BY_ROLE[nextRole],
    }));
  };

  const toggleModule = (mod: ModuleId) => {
    setForm((prev) => {
      const exists = prev.allowedModules.includes(mod);
      return {
        ...prev,
        allowedModules: exists
          ? prev.allowedModules.filter((m) => m !== mod)
          : [...prev.allowedModules, mod],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateOperatorProfileInput(
      form,
      existingProfiles,
      editingProfile?.id
    );
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;

    setSubmitting(true);
    try {
      await onSubmit(form);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#231A14]/45">
      <div className="bg-white border border-[#E5DFD5] rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#E5DFD5] pb-3">
          <h3 className="text-base font-bold text-[#231A14]">
            {editingProfile
              ? `Editar Perfil · ${editingProfile.code}`
              : 'Novo Perfil Operacional'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Código *
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.operatorProfile.codeMax}
                value={form.code}
                onChange={(e) =>
                  setForm((p) => ({...p, code: e.target.value.toUpperCase()}))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.code && (
                <p className="mt-1 text-xs text-[#B91C1C]">{errors.code}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Estado
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    status: e.target.value === 'inativo' ? 'inativo' : 'ativo',
                  }))
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="ativo">Ativo</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Nome do Operador *
              </label>
              <input
                type="text"
                maxLength={BLUEPRINT_CONSTRAINTS.operatorProfile.nameMax}
                value={form.name}
                onChange={(e) => setForm((p) => ({...p, name: e.target.value}))}
                placeholder="Ex: Manuel Tavares"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-[#B91C1C]">{errors.name}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Email Operacional (opcional)
              </label>
              <input
                type="email"
                maxLength={BLUEPRINT_CONSTRAINTS.operatorProfile.emailMax}
                value={form.email}
                onChange={(e) =>
                  setForm((p) => ({...p, email: e.target.value}))
                }
                placeholder="operador@palaciodopao.cv"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-[#B91C1C]">{errors.email}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Papel Operacional *
              </label>
              <select
                value={form.role}
                onChange={(e) =>
                  handleRoleChange(e.target.value as OperatorRole)
                }
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                {OPERATOR_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {OPERATOR_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1">
                Rota Padrão (opcional)
              </label>
              <input
                type="text"
                list="configured-route-options"
                maxLength={
                  BLUEPRINT_CONSTRAINTS.operatorProfile.defaultRouteMax
                }
                value={form.defaultRoute}
                onChange={(e) =>
                  setForm((p) => ({...p, defaultRoute: e.target.value}))
                }
                placeholder="Ex: Rota 01 - Plateau / Centro"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
              <datalist id="configured-route-options">
                {routes.map((r) => (
                  <option key={r.id} value={r.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#231A14] mb-2">
              Módulos Autorizados *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ALL_MODULE_IDS.map((mod) => {
                const checked = form.allowedModules.includes(mod);
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => toggleModule(mod)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#FAF3EC] border-[#9A4D16] text-[#231A14]'
                        : 'bg-white border-[#DCD4C8] text-[#6A5B50] hover:text-[#231A14]'
                    }`}
                  >
                    <span className="truncate">{MODULE_LABELS[mod]}</span>
                    {checked && (
                      <Check className="w-3.5 h-3.5 text-[#9A4D16] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
            {errors.allowedModules && (
              <p className="mt-1 text-xs text-[#B91C1C]">
                {errors.allowedModules}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#231A14] mb-1">
              Notas de Acesso / Turno
            </label>
            <textarea
              rows={2}
              maxLength={BLUEPRINT_CONSTRAINTS.operatorProfile.notesMax}
              value={form.notes}
              onChange={(e) => setForm((p) => ({...p, notes: e.target.value}))}
              className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5DFD5]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2C22] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'A guardar...'
                : editingProfile
                  ? 'Guardar Perfil'
                  : 'Criar Perfil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

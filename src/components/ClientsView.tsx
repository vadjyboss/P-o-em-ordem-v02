import React, {useMemo, useState} from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Power,
  X,
  Users,
  AlertCircle,
} from 'lucide-react';
import {
  ClientFormInput,
  ClientRecord,
  EntityStatus,
} from '../types/bakery';
import {
  BLUEPRINT_CONSTRAINTS,
  ValidationErrors,
  validateClientInput,
} from '../utils/validation';

interface ClientsViewProps {
  clients: ClientRecord[];
  loading: boolean;
  onCreateClient: (input: ClientFormInput) => Promise<void>;
  onUpdateClient: (id: string, input: ClientFormInput) => Promise<void>;
  onToggleStatus: (client: ClientRecord) => Promise<void>;
  modalOpen: boolean;
  onOpenCreateModal: () => void;
  onCloseModal: () => void;
}

const EMPTY_CLIENT_FORM: ClientFormInput = {
  code: '',
  name: '',
  nif: '',
  contact: '',
  address: '',
  zone: '',
  route: '',
  notes: '',
  status: 'ativo',
};

export function ClientsView({
  clients,
  loading,
  onCreateClient,
  onUpdateClient,
  onToggleStatus,
  modalOpen,
  onOpenCreateModal,
  onCloseModal,
}: ClientsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | EntityStatus>('todos');
  const [zoneFilter, setZoneFilter] = useState('todas');
  const [routeFilter, setRouteFilter] = useState('todas');

  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [inspectingClient, setInspectingClient] = useState<ClientRecord | null>(
    null
  );
  const [formState, setFormState] = useState<ClientFormInput>(EMPTY_CLIENT_FORM);
  const [formErrors, setFormErrors] = useState<
    ValidationErrors<ClientFormInput>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const zones = useMemo(
    () =>
      Array.from(new Set(clients.map((c) => c.zone).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, 'pt')
      ),
    [clients]
  );

  const routes = useMemo(
    () =>
      Array.from(new Set(clients.map((c) => c.route).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, 'pt')
      ),
    [clients]
  );

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'todos' && c.status !== statusFilter) return false;
      if (zoneFilter !== 'todas' && c.zone !== zoneFilter) return false;
      if (routeFilter !== 'todas' && c.route !== routeFilter) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.nif.toLowerCase().includes(q) ||
        c.contact.toLowerCase().includes(q) ||
        c.zone.toLowerCase().includes(q) ||
        c.route.toLowerCase().includes(q)
      );
    });
  }, [clients, searchTerm, statusFilter, zoneFilter, routeFilter]);

  const startCreate = () => {
    setEditingClient(null);
    const nextNum = clients.length + 1;
    setFormState({
      ...EMPTY_CLIENT_FORM,
      code: `CLI-${String(nextNum).padStart(3, '0')}`,
    });
    setFormErrors({});
    onOpenCreateModal();
  };

  const startEdit = (client: ClientRecord) => {
    setInspectingClient(null);
    setEditingClient(client);
    setFormState({
      code: client.code,
      name: client.name,
      nif: client.nif,
      contact: client.contact,
      address: client.address,
      zone: client.zone,
      route: client.route,
      notes: client.notes,
      status: client.status,
    });
    setFormErrors({});
    onOpenCreateModal();
  };

  const handleCloseForm = () => {
    setEditingClient(null);
    setFormErrors({});
    onCloseModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateClientInput(
      formState,
      clients.map((c) => ({id: c.id, code: c.code})),
      editingClient?.id
    );
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, formState);
      } else {
        await onCreateClient(formState);
      }
      handleCloseForm();
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (client: ClientRecord) => {
    setTogglingId(client.id);
    try {
      await onToggleStatus(client);
    } finally {
      setTogglingId(null);
    }
  };

  const activeCount = clients.filter((c) => c.status === 'ativo').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Clientes
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {activeCount}
            </span>{' '}
            ativos ·{' '}
            <span className="font-mono tabular-nums">
              {clients.length - activeCount}
            </span>{' '}
            inativos ·{' '}
            <span className="font-mono tabular-nums">{routes.length}</span>{' '}
            rotas registadas
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo Cliente
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por código, nome, NIF, contacto ou zona..."
            aria-label="Pesquisar clientes"
            className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] placeholder:text-[#6A5B50]/75 focus:outline-none focus:border-[#9A4D16]"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            aria-label="Filtrar por zona"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todas">Todas as zonas</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            aria-label="Filtrar por rota"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todas">Todas as rotas</option>
            {routes.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 flex items-center bg-[#F3EFE9] p-1 rounded-lg">
          {(['todos', 'ativo', 'inativo'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`flex-1 min-h-[34px] px-2 text-xs font-medium rounded-md transition-colors cursor-pointer capitalize ${
                statusFilter === st
                  ? 'bg-white text-[#231A14] shadow-xs'
                  : 'text-[#6A5B50] hover:text-[#231A14]'
              }`}
            >
              {st === 'todos' ? 'Todos' : st === 'ativo' ? 'Ativos' : 'Inativos'}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Empty / Loading */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-[#E5DFD5]">
            {Array.from({length: 5}).map((_, i) => (
              <div key={i} className="h-14 px-4 py-3 animate-pulse bg-white" />
            ))}
          </div>
        ) : filteredClients.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-10 h-10 text-[#6A5B50]/60 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#231A14]">
              Nenhum cliente encontrado com os critérios atuais
            </p>
            <p className="text-xs text-[#6A5B50] mt-1 mb-5">
              Ajuste os filtros de pesquisa ou registe um novo cliente na base
              operacional.
            </p>
            <button
              type="button"
              onClick={startCreate}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registar Primeiro Cliente
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Nome</th>
                    <th className="py-3 px-4">NIF</th>
                    <th className="py-3 px-4">Zona / Rota</th>
                    <th className="py-3 px-4">Contacto</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-sm">
                  {filteredClients.map((client) => (
                    <tr
                      key={client.id}
                      className="hover:bg-[#FAF8F5] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#231A14] whitespace-nowrap">
                        {client.code}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#231A14]">
                          {client.name}
                        </p>
                        <p className="text-xs text-[#6A5B50] truncate max-w-xs">
                          {client.address}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                        {client.nif || 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#231A14]">
                        <span>{client.zone}</span>
                        <span className="text-[#6A5B50]"> · {client.route}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6A5B50] max-w-[200px] truncate">
                        {client.contact}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            client.status === 'ativo'
                              ? 'text-[#15803D]'
                              : 'text-[#6A5B50]'
                          }
                        >
                          {client.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingClient(client)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                            title="Consultar cliente"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#6A5B50]" />
                            Consultar
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(client)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                            title="Editar cliente"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#6A5B50]" />
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === client.id}
                            onClick={() => handleToggle(client)}
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              client.status === 'ativo'
                                ? 'border-[#DCD4C8] text-[#B91C1C] hover:bg-[#B91C1C]/8'
                                : 'border-[#DCD4C8] text-[#15803D] hover:bg-[#15803D]/8'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {client.status === 'ativo' ? 'Desativar' : 'Ativar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden divide-y divide-[#E5DFD5]">
              {filteredClients.map((client) => (
                <div key={client.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                        {client.code} ·{' '}
                        <span
                          className={
                            client.status === 'ativo'
                              ? 'text-[#15803D] font-semibold'
                              : 'text-[#6A5B50] font-semibold'
                          }
                        >
                          {client.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </span>
                      </p>
                      <h3 className="text-base font-semibold text-[#231A14] mt-0.5">
                        {client.name}
                      </h3>
                    </div>
                  </div>
                  <div className="text-xs text-[#6A5B50] space-y-1">
                    <p>
                      {client.zone} · {client.route}
                    </p>
                    <p>{client.contact}</p>
                    <p>NIF: {client.nif || 'Não aplicável'}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setInspectingClient(client)}
                      className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Consultar
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(client)}
                      className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === client.id}
                      onClick={() => handleToggle(client)}
                      className={`min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        client.status === 'ativo'
                          ? 'text-[#B91C1C]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {client.status === 'ativo' ? 'Desativar' : 'Ativar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Inspect Client Modal */}
      {inspectingClient && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ficha de Cliente"
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <div>
                <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                  {inspectingClient.code} ·{' '}
                  {inspectingClient.status === 'ativo' ? 'Ativo' : 'Inativo'}
                </p>
                <h2 className="text-lg font-semibold text-[#231A14]">
                  {inspectingClient.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingClient(null)}
                aria-label="Fechar ficha"
                className="p-2 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-[#6A5B50]">NIF</p>
                  <p className="font-mono tabular-nums font-medium text-[#231A14] mt-0.5">
                    {inspectingClient.nif || 'Não aplicável'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Contacto</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectingClient.contact}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Zona</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectingClient.zone}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Rota</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectingClient.route}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-xs text-[#6A5B50]">Morada</p>
                <p className="font-medium text-[#231A14] mt-0.5">
                  {inspectingClient.address}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6A5B50]">Observações</p>
                <p className="text-[#231A14] mt-0.5">
                  {inspectingClient.notes || 'Sem observações registadas.'}
                </p>
              </div>
              {inspectingClient.isTestData && (
                <p className="text-xs text-[#6A5B50] border-t border-[#E5DFD5] pt-3">
                  Registo fictício criado para demonstração em Cabo Verde.
                </p>
              )}
            </div>
            <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#E5DFD5] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setInspectingClient(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => startEdit(inspectingClient)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium cursor-pointer"
              >
                Editar Cliente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Client Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingClient ? 'Editar Cliente' : 'Novo Cliente'}
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-2xl w-full my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#231A14]">
                {editingClient ? 'Editar Cliente' : 'Novo Cliente'}
              </h2>
              <button
                type="button"
                onClick={handleCloseForm}
                aria-label="Cancelar e fechar"
                className="p-2 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Código *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.client.codeMax}
                    value={formState.code}
                    onChange={(e) =>
                      setFormState({...formState, code: e.target.value.toUpperCase()})
                    }
                    placeholder="CLI-009"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.code && (
                    <p className="mt-1 text-xs text-[#B91C1C] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {formErrors.code}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Nome do Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.client.nameMax}
                    value={formState.name}
                    onChange={(e) =>
                      setFormState({...formState, name: e.target.value})
                    }
                    placeholder="Ex.: Padaria / Mercearia..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.name && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.name}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    NIF (quando aplicável — 9 dígitos)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={formState.nif}
                    onChange={(e) =>
                      setFormState({...formState, nif: e.target.value})
                    }
                    placeholder="Ex.: 214809310"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.nif && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.nif}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Contacto *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.client.contactMax}
                    value={formState.contact}
                    onChange={(e) =>
                      setFormState({...formState, contact: e.target.value})
                    }
                    placeholder="+238 261 00 00 · Responsável"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.contact && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.contact}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Morada *
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_CONSTRAINTS.client.addressMax}
                  value={formState.address}
                  onChange={(e) =>
                    setFormState({...formState, address: e.target.value})
                  }
                  placeholder="Rua, número, bairro..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                />
                {formErrors.address && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {formErrors.address}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Zona *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.client.zoneMax}
                    value={formState.zone}
                    onChange={(e) =>
                      setFormState({...formState, zone: e.target.value})
                    }
                    placeholder="Ex.: Plateau"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.zone && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.zone}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Rota *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.client.routeMax}
                    value={formState.route}
                    onChange={(e) =>
                      setFormState({...formState, route: e.target.value})
                    }
                    placeholder="Ex.: Rota 01 - Plateau"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.route && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.route}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Estado *
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        status: e.target.value === 'inativo' ? 'inativo' : 'ativo',
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm focus:outline-none focus:border-[#9A4D16]"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Observações
                </label>
                <textarea
                  rows={3}
                  maxLength={BLUEPRINT_CONSTRAINTS.client.notesMax}
                  value={formState.notes}
                  onChange={(e) =>
                    setFormState({...formState, notes: e.target.value})
                  }
                  placeholder="Horários de receção, particularidades de entrega, retorno de tabuleiros..."
                  className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                />
              </div>

              <div className="pt-4 border-t border-[#E5DFD5] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseForm}
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-6 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
                >
                  {submitting
                    ? 'A guardar...'
                    : editingClient
                      ? 'Guardar Alterações'
                      : 'Criar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

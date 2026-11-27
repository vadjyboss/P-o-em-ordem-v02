import React, {useMemo, useState} from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Power,
  X,
  Package,
  AlertCircle,
} from 'lucide-react';
import {
  EntityStatus,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  ProductCategory,
  ProductFormInput,
  ProductRecord,
} from '../types/bakery';
import {
  BLUEPRINT_CONSTRAINTS,
  ValidationErrors,
  formatCurrencyCVE,
  validateProductInput,
} from '../utils/validation';

interface ProductsViewProps {
  products: ProductRecord[];
  loading: boolean;
  onCreateProduct: (input: ProductFormInput) => Promise<void>;
  onUpdateProduct: (id: string, input: ProductFormInput) => Promise<void>;
  onToggleStatus: (product: ProductRecord) => Promise<void>;
  modalOpen: boolean;
  onOpenCreateModal: () => void;
  onCloseModal: () => void;
}

const EMPTY_PRODUCT_FORM: ProductFormInput = {
  internalCode: '',
  primaveraRef: '',
  name: '',
  category: 'Pão Tradicional',
  unit: 'Unidade',
  unitPrice: '',
  status: 'ativo',
};

export function ProductsView({
  products,
  loading,
  onCreateProduct,
  onUpdateProduct,
  onToggleStatus,
  modalOpen,
  onOpenCreateModal,
  onCloseModal,
}: ProductsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | ProductCategory>(
    'todas'
  );
  const [statusFilter, setStatusFilter] = useState<'todos' | EntityStatus>(
    'todos'
  );

  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(
    null
  );
  const [inspectingProduct, setInspectingProduct] =
    useState<ProductRecord | null>(null);
  const [formState, setFormState] =
    useState<ProductFormInput>(EMPTY_PRODUCT_FORM);
  const [formErrors, setFormErrors] = useState<
    ValidationErrors<ProductFormInput>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'todos' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'todas' && p.category !== categoryFilter)
        return false;
      if (!q) return true;
      return (
        p.internalCode.toLowerCase().includes(q) ||
        p.primaveraRef.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, searchTerm, categoryFilter, statusFilter]);

  const startCreate = () => {
    setEditingProduct(null);
    const nextNum = products.length + 1;
    setFormState({
      ...EMPTY_PRODUCT_FORM,
      internalCode: `PRD-${String(nextNum).padStart(3, '0')}`,
      primaveraRef: `PRI.ART.${String(nextNum).padStart(3, '0')}`,
    });
    setFormErrors({});
    onOpenCreateModal();
  };

  const startEdit = (product: ProductRecord) => {
    setInspectingProduct(null);
    setEditingProduct(product);
    setFormState({
      internalCode: product.internalCode,
      primaveraRef: product.primaveraRef,
      name: product.name,
      category: product.category,
      unit: product.unit,
      unitPrice: String(product.unitPrice),
      status: product.status,
    });
    setFormErrors({});
    onOpenCreateModal();
  };

  const handleCloseForm = () => {
    setEditingProduct(null);
    setFormErrors({});
    onCloseModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateProductInput(
      formState,
      products.map((p) => ({
        id: p.id,
        internalCode: p.internalCode,
        primaveraRef: p.primaveraRef,
      })),
      editingProduct?.id
    );
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (editingProduct) {
        await onUpdateProduct(editingProduct.id, formState);
      } else {
        await onCreateProduct(formState);
      }
      handleCloseForm();
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (product: ProductRecord) => {
    setTogglingId(product.id);
    try {
      await onToggleStatus(product);
    } finally {
      setTogglingId(null);
    }
  };

  const activeCount = products.filter((p) => p.status === 'ativo').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Produtos
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {activeCount}
            </span>{' '}
            ativos ·{' '}
            <span className="font-mono tabular-nums">
              {products.length - activeCount}
            </span>{' '}
            inativos · sincronização de referências Primavera
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo Produto
        </button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por código interno, referência Primavera ou nome..."
            aria-label="Pesquisar produtos"
            className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] placeholder:text-[#6A5B50]/75 focus:outline-none focus:border-[#9A4D16]"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(
                e.target.value === 'todas'
                  ? 'todas'
                  : (e.target.value as ProductCategory)
              )
            }
            aria-label="Filtrar por categoria"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todas">Todas as categorias</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center bg-[#F3EFE9] p-1 rounded-lg">
          {(['todos', 'ativo', 'inativo'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`flex-1 min-h-[34px] px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
        ) : filteredProducts.length === 0 ? (
          <div className="p-10 text-center">
            <Package className="w-10 h-10 text-[#6A5B50]/60 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#231A14]">
              Nenhum produto encontrado com os critérios atuais
            </p>
            <p className="text-xs text-[#6A5B50] mt-1 mb-5">
              Ajuste a pesquisa ou adicione um novo produto ao catálogo.
            </p>
            <button
              type="button"
              onClick={startCreate}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registar Primeiro Produto
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                    <th className="py-3 px-4">Código Interno</th>
                    <th className="py-3 px-4">Ref. Primavera</th>
                    <th className="py-3 px-4">Nome do Produto</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4">Unidade</th>
                    <th className="py-3 px-4 text-right">Preço Unitário</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-sm">
                  {filteredProducts.map((product) => (
                    <tr
                      key={product.id}
                      className="hover:bg-[#FAF8F5] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#231A14] whitespace-nowrap">
                        {product.internalCode}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                        {product.primaveraRef}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#231A14]">
                        {product.name}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                        {product.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-medium text-[#231A14] whitespace-nowrap">
                        {formatCurrencyCVE(product.unitPrice)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            product.status === 'ativo'
                              ? 'text-[#15803D]'
                              : 'text-[#6A5B50]'
                          }
                        >
                          {product.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingProduct(product)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#6A5B50]" />
                            Consultar
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(product)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#6A5B50]" />
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === product.id}
                            onClick={() => handleToggle(product)}
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#DCD4C8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              product.status === 'ativo'
                                ? 'text-[#B91C1C] hover:bg-[#B91C1C]/8'
                                : 'text-[#15803D] hover:bg-[#15803D]/8'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {product.status === 'ativo' ? 'Desativar' : 'Ativar'}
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
              {filteredProducts.map((product) => (
                <div key={product.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                        {product.internalCode} · {product.primaveraRef} ·{' '}
                        <span
                          className={
                            product.status === 'ativo'
                              ? 'text-[#15803D] font-semibold'
                              : 'text-[#6A5B50] font-semibold'
                          }
                        >
                          {product.status === 'ativo' ? 'Ativo' : 'Inativo'}
                        </span>
                      </p>
                      <h3 className="text-base font-semibold text-[#231A14] mt-0.5">
                        {product.name}
                      </h3>
                    </div>
                    <p className="font-mono tabular-nums text-sm font-semibold text-[#231A14] whitespace-nowrap">
                      {formatCurrencyCVE(product.unitPrice)}
                    </p>
                  </div>
                  <p className="text-xs text-[#6A5B50]">
                    {product.category} · {product.unit}
                  </p>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setInspectingProduct(product)}
                      className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Consultar
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(product)}
                      className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === product.id}
                      onClick={() => handleToggle(product)}
                      className={`min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        product.status === 'ativo'
                          ? 'text-[#B91C1C]'
                          : 'text-[#15803D]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {product.status === 'ativo' ? 'Desativar' : 'Ativar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Inspect Product Modal */}
      {inspectingProduct && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ficha de Produto"
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <div>
                <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                  {inspectingProduct.internalCode} ·{' '}
                  {inspectingProduct.status === 'ativo' ? 'Ativo' : 'Inativo'}
                </p>
                <h2 className="text-lg font-semibold text-[#231A14]">
                  {inspectingProduct.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingProduct(null)}
                aria-label="Fechar ficha"
                className="p-2 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-[#6A5B50]">Referência Primavera</p>
                  <p className="font-mono tabular-nums font-medium text-[#231A14] mt-0.5">
                    {inspectingProduct.primaveraRef}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Categoria</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectingProduct.category}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Unidade de Medida</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectingProduct.unit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Preço Unitário</p>
                  <p className="font-mono tabular-nums font-semibold text-[#231A14] mt-0.5">
                    {formatCurrencyCVE(inspectingProduct.unitPrice)}
                  </p>
                </div>
              </div>
              {inspectingProduct.isTestData && (
                <p className="text-xs text-[#6A5B50] border-t border-[#E5DFD5] pt-3">
                  Artigo fictício criado para demonstração em Cabo Verde.
                </p>
              )}
            </div>
            <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#E5DFD5] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setInspectingProduct(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => startEdit(inspectingProduct)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium cursor-pointer"
              >
                Editar Produto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Editar Produto' : 'Novo Produto'}
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-xl w-full my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#231A14]">
                {editingProduct ? 'Editar Produto' : 'Novo Produto'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Código Interno *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.product.internalCodeMax}
                    value={formState.internalCode}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        internalCode: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="PRD-011"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.internalCode && (
                    <p className="mt-1 text-xs text-[#B91C1C] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {formErrors.internalCode}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Referência Primavera *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.product.primaveraRefMax}
                    value={formState.primaveraRef}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        primaveraRef: e.target.value,
                      })
                    }
                    placeholder="PRI.PAO.011"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.primaveraRef && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.primaveraRef}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Nome do Produto *
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_CONSTRAINTS.product.nameMax}
                  value={formState.name}
                  onChange={(e) =>
                    setFormState({...formState, name: e.target.value})
                  }
                  placeholder="Ex.: Pão Tradicional..."
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                />
                {formErrors.name && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {formErrors.name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Categoria *
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        category: e.target.value as ProductCategory,
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm focus:outline-none focus:border-[#9A4D16]"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Unidade de Medida *
                  </label>
                  <select
                    value={formState.unit}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        unit: e.target.value as ProductFormInput['unit'],
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm focus:outline-none focus:border-[#9A4D16]"
                  >
                    {PRODUCT_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Preço Unitário (CVE) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={BLUEPRINT_CONSTRAINTS.product.maxPrice}
                    required
                    value={formState.unitPrice}
                    onChange={(e) =>
                      setFormState({...formState, unitPrice: e.target.value})
                    }
                    placeholder="25.00"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono tabular-nums text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                  {formErrors.unitPrice && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.unitPrice}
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
                        status:
                          e.target.value === 'inativo' ? 'inativo' : 'ativo',
                      })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm focus:outline-none focus:border-[#9A4D16]"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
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
                    : editingProduct
                      ? 'Guardar Alterações'
                      : 'Criar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

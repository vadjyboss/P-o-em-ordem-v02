import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  details: string | null;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      details: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedMessage = error.message;
    let details: string | null = null;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        parsedMessage = `Erro de acesso ao Firestore (${parsed.operationType}) no caminho "${parsed.path ?? 'desconhecido'}".`;
        details = parsed.error ?? null;
      }
    } catch {
      // Standard error message
    }

    return {
      hasError: true,
      errorMessage: parsedMessage || 'Ocorreu um erro inesperado na aplicação.',
      details,
    };
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F9F7F4] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5DFD5] rounded-xl p-8">
            <div className="flex items-center gap-3 text-[#B91C1C] mb-4">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-xl font-semibold text-[#231A14]">
                Falha de Operação
              </h1>
            </div>
            <p className="text-sm text-[#231A14] leading-relaxed mb-3">
              {this.state.errorMessage}
            </p>
            {this.state.details && (
              <p className="text-xs font-mono bg-[#F3EFE9] border border-[#E5DFD5] rounded-lg p-3 text-[#6A5B50] mb-6 break-words">
                {this.state.details}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] text-white text-sm font-medium hover:bg-[#7C3D11] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar Aplicação
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

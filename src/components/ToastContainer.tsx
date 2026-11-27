import {CheckCircle2, AlertCircle, X} from 'lucide-react';
import {ToastMessage} from '../types/bakery';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({toasts, onDismiss}: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0 print:hidden"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3.5 rounded-xl border bg-white shadow-sm transition-all ${
              isSuccess
                ? 'border-[#15803D]/30 text-[#231A14]'
                : 'border-[#B91C1C]/30 text-[#231A14]'
            }`}
          >
            {isSuccess ? (
              <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
            )}
            <p className="text-sm leading-snug flex-1">{toast.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Fechar notificação"
              className="text-[#6A5B50] hover:text-[#231A14] p-1 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

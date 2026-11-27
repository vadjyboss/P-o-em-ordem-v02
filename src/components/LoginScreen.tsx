import {useState} from 'react';
import {Wheat, LogIn, ShieldCheck, AlertCircle} from 'lucide-react';
import {useAuth} from '../context/AuthContext';

export function LoginScreen() {
  const {signInWithGoogle, authBusy, authError} = useAuth();
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F9F7F4] flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-5xl w-full bg-white border border-[#E5DFD5] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 rounded-lg bg-[#231A14] text-[#F9F7F4] flex items-center justify-center shrink-0">
                <Wheat className="w-5 h-5" />
              </div>
              <div>
                <p className="font-display font-bold text-lg tracking-tight text-[#231A14] leading-none">
                  PÃO EM ORDEM
                </p>
                <p className="text-xs text-[#6A5B50] mt-1">
                  Gestão Operacional de Panificação
                </p>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold text-[#231A14] tracking-tight leading-tight mb-4">
              Controlo rigoroso da produção à entrega.
            </h1>
            <p className="text-base text-[#6A5B50] leading-relaxed mb-8">
              Plataforma operacional desenhada para o fluxo da{' '}
              <span className="font-medium text-[#231A14]">
                Padaria Palácio do Pão
              </span>{' '}
              — centralização de clientes, catálogo Primavera, encomendas,
              produção e conferência de distribuição.
            </p>

            <div className="border-t border-[#E5DFD5] pt-6 mb-8 space-y-3 text-sm text-[#6A5B50]">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
                <span>
                  Dados persistentes no Cloud Firestore isolados por sessão
                  autenticada.
                </span>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
                <span>
                  Conjunto inicial de clientes e produtos de demonstração
                  (Cabo Verde) pronto a testar.
                </span>
              </div>
            </div>
          </div>

          <div>
            {authError && (
              <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#B91C1C]/8 border border-[#B91C1C]/25 text-sm text-[#B91C1C]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authBusy}
              className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {authBusy ? 'A autenticar...' : 'Entrar com Conta Google'}
            </button>

            <p className="mt-4 text-xs text-[#6A5B50]">
              Projeto Final de Formação Activation · Ambiente de Demonstração
              com Dados Fictícios
            </p>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[540px] bg-[#F3EFE9]">
          {!imageFailed ? (
            <img
              src="/src/assets/images/login_bakery_craft_1795544121758.jpg"
              alt="Bancada de pães artesanais frescos numa padaria ao amanhecer"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#F3EFE9] to-[#E5DFD5]">
              <Wheat className="w-12 h-12 text-[#9A4D16] mb-3" />
              <p className="font-display font-semibold text-[#231A14]">
                Padaria Palácio do Pão
              </p>
              <p className="text-xs text-[#6A5B50] mt-1">
                Fluxo Operacional · Praia, Cabo Verde
              </p>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-[#231A14]/85 via-[#231A14]/45 to-transparent text-white">
            <p className="text-xs text-[#F3EFE9]/90 mb-1">
              Referência Operacional
            </p>
            <p className="font-display font-semibold text-base">
              Primeira Implementação: Dashboard, Clientes e Produtos
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

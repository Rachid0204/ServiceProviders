import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { uiText } from '../i18n/uiCopy.ts';

interface Props {
  children: ReactNode;
  variant?: 'fullscreen' | 'section';
  resetKey?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

function getActiveIsAr(): boolean {
  if (typeof document !== 'undefined') {
    const lang = document.documentElement.getAttribute('lang');
    const dir = document.documentElement.getAttribute('dir');
    if (lang === 'ar' || dir === 'rtl') return true;
  }
  return false;
}

function isDevRuntime(): boolean {
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  return Boolean(env?.DEV);
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected application error',
    };
  }

  public componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log raw technical details & component stacks ONLY in local development (AUD-P2-05).
    // Production users never see internal Firestore paths, operation types, or serialized JSON.
    if (isDevRuntime()) {
      console.error('Uncaught application error:', error, errorInfo);
    } else {
      console.error('Application boundary caught an unexpected error.');
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.variant !== 'section' && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      const isAr = getActiveIsAr();
      const isSection = this.props.variant === 'section';
      const isDev = isDevRuntime();

      const fallbackTitleFr = 'Une erreur inattendue est survenue';
      const fallbackTitleAr = 'حدث خطأ غير متوقع';
      const fallbackDescFr =
        'Cette section n’a pas pu se charger correctement. Rechargez la page ou revenez à l’accueil pour continuer en toute sécurité.';
      const fallbackDescAr =
        'تعذّر تحميل هذه الصفحة بشكل سليم. يرجى إعادة المحاولة أو العودة إلى الصفحة الرئيسية للمتابعة بأمان.';
      const retryFr = isSection ? 'Réessayer' : 'Recharger la page';
      const retryAr = isSection ? 'إعادة المحاولة' : 'إعادة التحميل';
      const retryLabel = [isAr ? retryAr : retryFr, isAr ? retryFr : retryAr].join(' / ');
      const homeFallbackFr = 'Retour à l’accueil';
      const homeFallbackAr = 'العودة إلى الرئيسية';
      const homeLabel =
        uiText(isAr).profile?.retourALAccueil || (isAr ? homeFallbackAr : homeFallbackFr);

      const containerClasses = isSection
        ? 'min-h-[45vh] bg-slate-50 flex items-center justify-center p-6'
        : 'min-h-screen bg-slate-50 flex items-center justify-center p-6';

      return (
        <div role="alert" className={containerClasses}>
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm space-y-4">
            <div className="flex items-start gap-3 text-rose-700">
              <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base sm:text-lg font-semibold text-slate-900">
                  {isAr ? fallbackTitleAr : fallbackTitleFr}
                </h1>
                <p className="text-xs font-medium text-slate-500">
                  {isAr ? fallbackTitleFr : fallbackTitleAr}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
              <p>{isAr ? fallbackDescAr : fallbackDescFr}</p>
              <p className="text-xs text-slate-500" dir={isAr ? 'ltr' : 'rtl'}>
                {isAr ? fallbackDescFr : fallbackDescAr}
              </p>
            </div>

            {isDev && this.state.errorMessage && (
              <details className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                <summary className="cursor-pointer font-medium text-slate-800">
                  Diagnostic (dev only)
                </summary>
                <pre className="mt-2 whitespace-pre-wrap break-words font-mono-tabular text-[11px] text-slate-600">
                  {this.state.errorMessage}
                </pre>
              </details>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{retryLabel}</span>
              </button>
              <a
                href="/"
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Home className="w-4 h-4" />
                <span>{homeLabel}</span>
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

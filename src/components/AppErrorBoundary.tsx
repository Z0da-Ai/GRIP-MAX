import React from 'react';
import { AlertTriangle, Download, RotateCcw, ShieldAlert } from 'lucide-react';
import { AppLang } from '../types/grip';
import { gripStorage } from '../services/gripStorage';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  lang?: AppLang;
  scope?: 'root' | 'panel';
  sectionName?: string;
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Crash-containment boundary so a single view or corrupted state item
 * never white-screens Grip. Offers instant recovery + local JSON backup export.
 */
export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Unexpected runtime error';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[Grip ErrorBoundary]', this.props.sectionName || 'app', error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  private handleExportBackup = () => {
    try {
      const json = gripStorage.exportFullBackupJson();
      const blob = new Blob([json], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `grip-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore export errors in restricted environments
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isAr = (this.props.lang || 'ar') === 'ar';
    const isRoot = (this.props.scope || 'panel') === 'root';

    if (!isRoot) {
      return (
        <div
          role="alert"
          dir={isAr ? 'rtl' : 'ltr'}
          className="rounded-2xl border border-amber-500/30 bg-zinc-900/90 p-4 text-zinc-100 shadow-lg"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm font-semibold">
                {isAr
                  ? `حصل خطأ بسيط في ${this.props.sectionName || 'القسم ده'} — بياناتك بأمان`
                  : `Something went wrong in ${this.props.sectionName || 'this section'} — your data is safe`}
              </p>
              <p className="truncate text-xs text-zinc-400">{this.state.errorMessage}</p>
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAr ? 'إعادة تحميل القسم' : 'Reload Section'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        dir={isAr ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-[#0B0B10] p-6 text-zinc-100"
      >
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-bold">
                {isAr ? 'جريب احتوى خطأ غير متوقع' : 'Grip caught an unexpected error'}
              </h1>
              <p className="text-xs text-zinc-400">
                {isAr
                  ? 'نقاطك ومهامك وسجل العمليات محفوظين محلياً بدون فقدان.'
                  : 'Your points ledger, tasks, and local history remain safely stored.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs text-zinc-400 font-mono break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white"
            >
              <RotateCcw className="h-4 w-4" />
              {isAr ? 'حاول تاني' : 'Try Again'}
            </button>
            <button
              type="button"
              onClick={this.handleExportBackup}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <Download className="h-4 w-4" />
              {isAr ? 'نسخة احتياطية' : 'Export Backup'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

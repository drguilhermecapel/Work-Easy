import React from 'react';
import { falha as t } from '../copy/comum/falha';
import { captureError } from '../lib/observability';
import { repairFiles } from '../lib/repairFiles';
import { reloadStaleTab } from '../lib/staleTab';
import { keepStaticPageOnError } from '../lib/staticHandoff';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
  /** The file of the page did not arrive: the internet of the person, most of the time. */
  noFile?: boolean;
}

/** Chrome, Firefox, Safari and Vite, in this order. */
const NO_FILE = /failed to fetch dynamically|error loading dynamically|importing a module script failed|javascript mime type|unable to preload/i;

/**
 * Last line of defence for rendering errors. Shows a sentence in pt-BR (never the raw
 * error) and reports the exception to Sentry when error reporting is enabled. While a
 * prerendered static page is still on screen (lib/staticHandoff.ts), that page stays
 * instead, with a reload notice, and this screen is left in the hidden container.
 * A tab older than the published site reloads by itself, once (lib/staleTab.ts).
 */
class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { failed: true, noFile: NO_FILE.test(error instanceof Error ? error.message : '') };
  }

  componentDidMount(): void {
    window.addEventListener('popstate', this.leave);
  }

  componentWillUnmount(): void {
    window.removeEventListener('popstate', this.leave);
  }

  /** The phone's Back: the page before the one that broke is drawn again. */
  private leave = (): void => {
    if (this.state.failed) this.setState({ failed: false });
  };

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    captureError(error, { componentStack: info.componentStack ?? '' });
    keepStaticPageOnError();
    void reloadStaleTab();
  }

  private again = (): void => {
    if (!this.state.noFile) return window.location.reload();
    void repairFiles().finally(() => window.location.reload());
  };

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-bold text-gray-900">{this.state.noFile ? t.semArquivo : t.titulo}</h1>
          <p className="text-base text-gray-700">{this.state.noFile ? t.semArquivoTexto : t.texto}</p>
          <button
            type="button"
            onClick={this.again}
            className="min-h-12 w-full rounded-xl bg-primary px-4 py-3 text-base font-semibold text-white hover:bg-primary-strong"
          >
            {this.state.noFile ? t.tentar : t.recarregar}
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;

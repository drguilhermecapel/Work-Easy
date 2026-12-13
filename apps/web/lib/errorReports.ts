// First-party error reports: used when no Sentry DSN is configured. Each report goes to
// the public.report_client_error RPC with the release, the path (no query or fragment)
// and the error's name, message and stack, all masked by scrubText first. No user,
// session, form content, cookie or header is sent. The database masks again and keeps
// a global cap; here a page sends at most MAX_REPORTS and never the same error twice.
import { scrubText } from './observability';

export interface ClientErrorReport {
  p_release: string;
  p_path: string;
  p_name: string;
  p_message: string;
  p_stack: string;
}

export type SendReport = (report: ClientErrorReport) => PromiseLike<unknown>;

export const MAX_REPORTS = 5;

const clip = (text: string, limit: number): string => scrubText(text).slice(0, limit);

const partsOf = (error: unknown): { name: string; message: string; stack: string } => {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack ?? '' };
  if (typeof error === 'string') return { name: 'Error', message: error, stack: '' };
  return { name: 'Error', message: 'Erro sem mensagem', stack: '' };
};

// Errors from other origins (extensions, third-party scripts) arrive without details.
const isOpaque = (message: string): boolean => message === 'Script error.' || message === 'Script error';

/** Returns a reporter that sends each distinct error once, up to MAX_REPORTS per page. */
export const createErrorReporter = (
  send: SendReport,
  { release = '', path = () => globalThis.location?.pathname ?? '' }: { release?: string; path?: () => string } = {},
) => {
  const seen = new Set<string>();
  return (error: unknown, context: Record<string, string> = {}): void => {
    const { name, message, stack } = partsOf(error);
    if (isOpaque(message)) return;
    const key = `${name}:${message}`;
    if (seen.has(key) || seen.size >= MAX_REPORTS) return;
    seen.add(key);
    const extra = context.componentStack ? `\n${context.componentStack}` : '';
    const report: ClientErrorReport = {
      p_release: release.slice(0, 64),
      p_path: clip(path().split(/[?#]/)[0] ?? '', 200),
      p_name: clip(name, 120),
      p_message: clip(message, 500),
      p_stack: clip(`${stack}${extra}`, 4000),
    };
    // A report that fails is dropped: reporting must never break the app or loop.
    Promise.resolve()
      .then(() => send(report))
      .then(undefined, () => undefined);
  };
};

/** Sends uncaught errors and unhandled promise rejections to the reporter. */
export const listenForUncaughtErrors = (
  report: (error: unknown) => void,
  target: Pick<Window, 'addEventListener'> = window,
): void => {
  target.addEventListener('error', event => {
    const { error, message } = event as ErrorEvent;
    report(error ?? message);
  });
  target.addEventListener('unhandledrejection', event => {
    report((event as PromiseRejectionEvent).reason);
  });
};

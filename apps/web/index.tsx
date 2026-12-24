import React from 'react';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import PwaUpdateNotice from './components/PwaUpdateNotice';
import { initNativeShell } from './platform/native';
import { listenForInstallPrompt } from './platform/installPrompt';
import { initObservability, readObservabilityConfig, setFallbackReporter } from './lib/observability';
import { createErrorReporter, listenForUncaughtErrors } from './lib/errorReports';
import { supabase } from './lib/supabase';
import { mountWithStaticHandoff } from './lib/staticHandoff';
import { applyTheme, storedTheme } from './lib/theme';
import { applyUiSize, storedUiSize } from './lib/uiSize';
import './index.css';

// Before the first paint of React: a stored dark theme marks the document and starts fetching its stylesheet
void applyTheme(storedTheme());
// and "Letras e botões maiores" sets the root size, so the first paint already has the size the person chose
applyUiSize(storedUiSize());

void initNativeShell();
listenForInstallPrompt();
// Checked here, on the variable itself, so the build can drop the SDK when no DSN is set.
if (import.meta.env.VITE_SENTRY_DSN) {
  void initObservability();
} else if (supabase) {
  // No Sentry: errors go to the app's own database, masked (lib/errorReports.ts).
  const client = supabase;
  const report = createErrorReporter(payload => client.rpc('report_client_error', payload), {
    release: readObservabilityConfig().release,
  });
  setFallbackReporter(report);
  listenForUncaughtErrors(error => report(error));
}

// The market in force, from the server (plan FD-08): the build already carries its values, so the first screen does not wait
if (supabase) void import('./services/market').then(({ loadMarket }) => loadMarket()).catch(() => {});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// A content page prerendered by scripts/prerender.mjs stays on screen until React has the same route ready (lib/staticHandoff.tsx).
// The native shells use hash URLs and have no static pages.
mountWithStaticHandoff(
  rootElement,
  <React.StrictMode>
    <ErrorBoundary>
      <App />
      <PwaUpdateNotice />
    </ErrorBoundary>
  </React.StrictMode>,
  { enabled: import.meta.env.VITE_ROUTER !== 'hash' },
);

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ToastProvider } from './components/ToastProvider.tsx';
import { MarketplaceProvider } from './app/providers/MarketplaceContext.tsx';
import { AppRouter } from './app/router.tsx';
import { GlobalModals } from './app/providers/GlobalModals.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

export function MarketplaceApp() {
  return (
    <ToastProvider>
      <MarketplaceProvider>
        <AppRouter />
        <OfflineIndicator />
        <ErrorBoundary variant="section">
          <GlobalModals />
        </ErrorBoundary>
      </MarketplaceProvider>
    </ToastProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MarketplaceApp />
    </ErrorBoundary>
  );
}

import { createContext, use, useContext } from 'react';
import type { VettedProvider } from '../../utils/marketplace.ts';
import { DEFAULT_SYSTEM_SETTINGS, type SystemSettingsRecord } from '../../utils/systemSettings.ts';
import type { useProviders } from '../../hooks/useProviders.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface ProvidersContextValue {
  systemSettings: SystemSettingsRecord;
  updateLocalSettings: (next: SystemSettingsRecord) => void;
  supportWhatsAppUrl: string;
  allProviders: VettedProvider[];
  firestoreProviders: VettedProvider[];
  isLoadingProviders: boolean;
  hasMoreProviders: boolean;
  isLoadingMoreProviders: boolean;
  loadMoreProviders: () => Promise<void>;
  queryProvidersByFilters: ReturnType<typeof useProviders>['queryProvidersByFilters'];
  ownProvider: VettedProvider | null;
  isProviderAccount: boolean;
  favoriteProviderIds: string[];
  toggleFavoriteProvider: (providerId: string) => Promise<void>;
  toggleProviderAvailability: ReturnType<typeof useProviders>['toggleProviderAvailability'];
  applyLocalReviewOverride: ReturnType<typeof useProviders>['applyLocalReviewOverride'];
  applyAdminProviderOverride: ReturnType<typeof useProviders>['applyAdminProviderOverride'];
  removeProviderReview: ReturnType<typeof useProviders>['removeProviderReview'];
}

export const ProvidersContext = createContext<ProvidersContextValue | null>(null);

export const INITIAL_PROVIDERS_VALUE: ProvidersContextValue = {
  systemSettings: DEFAULT_SYSTEM_SETTINGS,
  updateLocalSettings: () => {},
  supportWhatsAppUrl: '',
  allProviders: [],
  firestoreProviders: [],
  isLoadingProviders: true,
  hasMoreProviders: false,
  isLoadingMoreProviders: false,
  loadMoreProviders: async () => {},
  queryProvidersByFilters: (async () => []) as unknown as ProvidersContextValue['queryProvidersByFilters'],
  ownProvider: null,
  isProviderAccount: false,
  favoriteProviderIds: [],
  toggleFavoriteProvider: async () => {},
  toggleProviderAvailability: (async () => {}) as unknown as ProvidersContextValue['toggleProviderAvailability'],
  applyLocalReviewOverride: () => {},
  applyAdminProviderOverride: () => {},
  removeProviderReview: () => {},
};

export function useProvidersDomain(): ProvidersContextValue {
  const focused = useContext(ProvidersContext);
  if (focused) return focused;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      systemSettings: legacy.systemSettings,
      updateLocalSettings: legacy.updateLocalSettings,
      supportWhatsAppUrl: legacy.supportWhatsAppUrl,
      allProviders: legacy.allProviders,
      firestoreProviders: legacy.firestoreProviders,
      isLoadingProviders: legacy.isLoadingProviders,
      hasMoreProviders: legacy.hasMoreProviders,
      isLoadingMoreProviders: legacy.isLoadingMoreProviders,
      loadMoreProviders: legacy.loadMoreProviders,
      queryProvidersByFilters: legacy.queryProvidersByFilters,
      ownProvider: legacy.ownProvider,
      isProviderAccount: Boolean(
        legacy.ownProvider ||
          legacy.userProfile?.role === 'provider' ||
          legacy.userProfile?.role === 'both'
      ),
      favoriteProviderIds: legacy.favoriteProviderIds,
      toggleFavoriteProvider: legacy.toggleFavoriteProvider,
      toggleProviderAvailability: legacy.toggleProviderAvailability,
      applyLocalReviewOverride: () => {},
      applyAdminProviderOverride: legacy.applyAdminProviderOverride,
      removeProviderReview: legacy.removeProviderReview,
    };
  }
  throw new Error('useProvidersDomain must be used inside MarketplaceProvider');
}

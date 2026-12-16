import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { User } from 'firebase/auth';
import {
  UnlockedLeadProvidersStrip,
  PostLeadFollowUpBanner,
} from '../components/dashboards/UnlockedLeadProvidersStrip.tsx';
import { PhoneOtpVerificationBox } from '../components/PhoneOtpVerificationBox.tsx';
import { MaskedLeadCard } from '../components/wallet/MaskedLeadCard.tsx';
import { LowBalanceBanner } from '../components/wallet/LowBalanceBanner.tsx';
import { PwaInstallBanner } from '../components/PwaInstallBanner.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { JobPostRecord } from '../utils/marketplace.ts';
import type { LeadRecord } from '../types/wallet.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SAMPLE_JOB: JobPostRecord = {
  id: 'lead_ui_1',
  jobRef: 'JOB-UI1',
  clientId: 'client_1',
  clientName: 'Nadia Benali',
  clientPhone: '+212661234567',
  title: 'Installation chauffe-eau',
  category: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  description: 'Installation complète chauffe-eau 50L.',
  budgetMad: 600,
  urgency: 'this_week',
  preferredDate: '2026-12-20',
  preferredTimeSlot: '09:00 - 12:00',
  status: 'open',
  proposalCount: 1,
  clientSegment: 'syndic',
  createdAtIso: '2026-12-15',
};

const SAMPLE_LEAD: LeadRecord = {
  id: 'lead_ui_1',
  clientId: 'client_1',
  jobRef: 'JOB-UI1',
  title: 'Installation chauffe-eau',
  trade: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  description: 'Installation complète chauffe-eau 50L.',
  photos: [],
  budgetMad: 600,
  urgency: 'this_week',
  preferredDate: '2026-12-20',
  preferredTimeSlot: '09:00 - 12:00',
  creditCost: 2,
  unlockedCount: 1,
  maxUnlocks: 3,
  unlockedBy: ['prov_1'],
  clientPhoneVerified: true,
  clientSegment: 'syndic',
  status: 'open',
  createdAtIso: '2026-12-15T10:00:00.000Z',
  updatedAtIso: '2026-12-15T10:00:00.000Z',
};

describe('Phase 1-5 Market Readiness UI Components', () => {
  it('renders UnlockedLeadProvidersStrip modal, submits completion review, and toggles PostLeadFollowUpBanner', async () => {
    const onConfirm = vi.fn().mockResolvedValue({
      leadId: 'lead_ui_1',
      bookingId: 'lead_lead_ui_1',
      reviewId: 'lead_lead_ui_1',
      providerUid: 'prov_1',
      rating: 5,
      ratingAvg: 4.9,
      reviewCount: 4,
      completedJobs: 12,
      alreadyCompleted: false,
    });
    const onGoToJobs = vi.fn();
    const onDismiss = vi.fn();

    render(
      <div>
        <PostLeadFollowUpBanner
          staleOpenCount={2}
          lang="fr"
          onGoToJobs={onGoToJobs}
          onDismiss={onDismiss}
        />
        <UnlockedLeadProvidersStrip
          job={SAMPLE_JOB}
          lead={SAMPLE_LEAD}
          unlockedProviders={[
            {
              uid: 'prov_1',
              name: 'Maâlem Karim',
              verifiedBadge: true,
              ratingAvg: 4.8,
              reviewCount: 3,
            },
          ]}
          lang="fr"
          onConfirmCompletion={onConfirm}
        />
      </div>
    );

    expect(screen.getByText('Maâlem Karim')).toBeInTheDocument();

    const confirmOpenBtn = screen.getByRole('button', { name: /Confirmer/i });
    fireEvent.click(confirmOpenBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: 'lead_ui_1',
        providerUid: 'prov_1',
        rating: 5,
        finalPriceMad: 600,
      })
    );
  });

  it('handles WhatsApp OTP verified badge state and send -> verify code flow in PhoneOtpVerificationBox', async () => {
    const onPhoneVerified = vi.fn();
    const getIdTokenMock = vi.fn().mockResolvedValue('mock-id-token');
    const fakeUser = {
      uid: 'client_1',
      getIdToken: getIdTokenMock,
    } as unknown as User;

    const { rerender } = render(
      <PhoneOtpVerificationBox
        phone="0661234567"
        lang="fr"
        firebaseUser={fakeUser}
        verifiedPhoneE164="+212661234567"
        onPhoneVerified={onPhoneVerified}
      />
    );

    expect(screen.getByTestId('phone-otp-verified-badge')).toBeInTheDocument();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ sent: true, cooldownSec: 60 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ verified: true, phoneE164: '+212661234567' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    rerender(
      <PhoneOtpVerificationBox
        phone="0661234567"
        lang="fr"
        firebaseUser={fakeUser}
        verifiedPhoneE164={null}
        onPhoneVerified={onPhoneVerified}
      />
    );

    fireEvent.click(screen.getByTestId('phone-otp-send-btn'));

    const otpInput = await screen.findByTestId('phone-otp-code-input');
    fireEvent.change(otpInput, { target: { value: '482910' } });

    fireEvent.click(screen.getByTestId('phone-otp-confirm-btn'));

    await waitFor(() => {
      expect(onPhoneVerified).toHaveBeenCalledWith('+212661234567');
    });
    expect(getIdTokenMock).toHaveBeenCalledWith(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('displays B2B segment badge on MaskedLeadCard only for non-household segments', () => {
    const baseProps = {
      lang: 'fr' as const,
      t: TRANSLATIONS.fr,
      currentUid: 'prov_2',
      leadMeta: SAMPLE_LEAD,
      isDeepLinked: false,
      hasZonesConfigured: false,
      zoneEval: { matches: true, reason: 'city_fallback' as const, distanceKm: null },
      walletBalance: 10,
      isCinVerified: true,
      isQuoting: false,
      onUnlockLead: vi.fn().mockResolvedValue(undefined),
      onFlagUnreachable: vi.fn().mockResolvedValue(undefined),
      onOpenQuoteComposer: vi.fn(),
      onWithdrawProposal: vi.fn(),
    };

    const { rerender } = render(<MaskedLeadCard {...baseProps} job={SAMPLE_JOB} />);
    expect(screen.getByTestId('lead-b2b-badge-lead_ui_1')).toBeInTheDocument();

    rerender(
      <MaskedLeadCard
        {...baseProps}
        job={{ ...SAMPLE_JOB, clientSegment: 'household' }}
      />
    );
    expect(screen.queryByTestId('lead-b2b-badge-lead_ui_1')).not.toBeInTheDocument();
  });

  it('renders LowBalanceBanner when balance <= 2 and PwaInstallBanner on beforeinstallprompt', async () => {
    const onOpenTopup = vi.fn();
    const { rerender } = render(
      <LowBalanceBanner balance={2} lang="fr" onOpenTopup={onOpenTopup} />
    );

    expect(screen.getByTestId('provider-low-balance-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('low-balance-recharge-btn'));
    expect(onOpenTopup).toHaveBeenCalledTimes(1);

    rerender(<LowBalanceBanner balance={5} lang="fr" onOpenTopup={onOpenTopup} />);
    expect(screen.queryByTestId('provider-low-balance-banner')).not.toBeInTheDocument();

    window.localStorage.removeItem('mk_pwa_banner_dismissed');
    render(<PwaInstallBanner lang="fr" />);
    expect(screen.queryByTestId('pwa-install-banner')).not.toBeInTheDocument();

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const installEvent = Object.assign(new Event('beforeinstallprompt'), {
      prompt: promptMock,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'android' }),
    });
    fireEvent(window, installEvent);

    expect(await screen.findByTestId('pwa-install-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pwa-install-btn'));
    await waitFor(() => {
      expect(promptMock).toHaveBeenCalledTimes(1);
    });
  });
});

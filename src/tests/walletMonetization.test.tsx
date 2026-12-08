import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProviderWalletTab } from '../components/wallet/ProviderWalletTab.tsx';
import { MaskedLeadCard } from '../components/wallet/MaskedLeadCard.tsx';
import { FinanceCreditsModule } from '../components/admin/FinanceCreditsModule.tsx';
import { LeadsDispatchModule } from '../components/admin/LeadsDispatchModule.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { LeadRecord, ProviderWallet, TopupRequest, WalletLedgerEntry } from '../types/wallet.ts';
import type { JobPostRecord } from '../utils/marketplace.ts';

const SAMPLE_WALLET: ProviderWallet = {
  uid: 'maalem_1',
  balance: 12,
  artisanRefCode: 'MK-4082A',
  welcomeBonusClaimed: true,
  totalPurchasedMAD: 250,
  proPassExpiresAtIso: null,
  updatedAtIso: '2026-06-01T10:00:00.000Z',
};

const SAMPLE_LEDGER: WalletLedgerEntry[] = [
  {
    id: 'tx_1',
    uid: 'maalem_1',
    type: 'topup_cashplus',
    amount: 30,
    referenceId: 'req_1',
    idempotencyKey: 'topup_req_1',
    note: 'Recharge artisan (250 DH — cashplus)',
    createdAtIso: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 'tx_2',
    uid: 'maalem_1',
    type: 'lead_unlock',
    amount: -2,
    referenceId: 'lead_1',
    idempotencyKey: 'unlock_lead_1_maalem_1',
    note: 'Déblocage contact #JOB-101',
    createdAtIso: '2026-06-01T10:30:00.000Z',
  },
];

const SAMPLE_JOB: JobPostRecord = {
  id: 'lead_1',
  jobRef: 'JOB-101',
  clientId: 'client_1',
  clientName: 'Karim Tazi',
  clientPhone: '+212661445566',
  title: 'Fuite robinet cuisine',
  category: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  description: 'Fuite importante sous évier de cuisine.',
  budgetMad: 450,
  urgency: 'this_week',
  preferredDate: '2026-06-05',
  preferredTimeSlot: '09:00 - 12:00',
  status: 'open',
  proposalCount: 0,
  createdAtIso: '2026-06-01',
};

const SAMPLE_LEAD_META: LeadRecord = {
  id: 'lead_1',
  clientId: 'client_1',
  jobRef: 'JOB-101',
  title: 'Fuite robinet cuisine',
  trade: 'Plomberie',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  description: 'Fuite importante sous évier de cuisine.',
  photos: [],
  budgetMad: 450,
  urgency: 'this_week',
  preferredDate: '2026-06-05',
  preferredTimeSlot: '09:00 - 12:00',
  creditCost: 2,
  unlockedCount: 1,
  maxUnlocks: 3,
  unlockedBy: ['other_maalem'],
  status: 'open',
  clientPhoneVerified: true,
  createdAtIso: '2026-06-01T08:00:00.000Z',
  updatedAtIso: '2026-06-01T08:00:00.000Z',
};

describe('Lead Credit Monetization UI', () => {
  it('ProviderWalletTab renders balance, MK-XXXX code, 3 MAD packs, ledger, and live TopupModal instructions', async () => {
    const onSubmitTopup = vi.fn().mockResolvedValue({});
    const liveTopupInstructions = {
      bankName: 'Attijariwafa Bank',
      beneficiaryName: 'Moul L’Khedma SARL',
      rib: '007 780 0009999999999999 42',
      cashplusBeneficiary: 'Moul L’Khedma CashPlus',
      wafacashBeneficiary: 'Moul L’Khedma Wafacash',
      supportWhatsAppPhone: '+212661223344',
    };
    render(
      <ProviderWalletTab
        lang="fr"
        uid="maalem_1"
        providerName="Maâlem Hassan"
        isCinVerified={true}
        wallet={SAMPLE_WALLET}
        ledger={SAMPLE_LEDGER}
        topupRequests={[]}
        topupInstructions={liveTopupInstructions}
        onSubmitTopupRequest={onSubmitTopup}
      />
    );

    expect(screen.getByTestId('wallet-balance-value')).toHaveTextContent('12');
    expect(screen.getByTestId('wallet-ref-code')).toHaveTextContent('MK-4082A');
    expect(screen.getByTestId('credit-pack-card-depart')).toBeInTheDocument();
    expect(screen.getByTestId('credit-pack-card-artisan')).toBeInTheDocument();
    expect(screen.getByTestId('credit-pack-card-equipe')).toBeInTheDocument();
    expect(screen.getByTestId('wallet-ledger-list')).toHaveTextContent('+30');
    expect(screen.getByTestId('wallet-ledger-list')).toHaveTextContent('-2');

    // Open TopupModal on Popular Artisan pack, check live RIB, switch to CashPlus, and submit
    fireEvent.click(screen.getByTestId('select-pack-artisan'));
    expect(screen.getByTestId('topup-modal')).toBeInTheDocument();
    expect(screen.getByTestId('topup-modal-ref-code')).toHaveTextContent('MK-4082A');
    expect(screen.getByTestId('topup-modal')).toHaveTextContent('007 780 0009999999999999 42');
    expect(screen.getByTestId('topup-modal')).toHaveTextContent('Attijariwafa Bank');

    fireEvent.click(screen.getByTestId('topup-method-cashplus'));
    expect(screen.getByTestId('topup-modal')).toHaveTextContent('Moul L’Khedma CashPlus');
    expect(screen.getByTestId('topup-whatsapp-link')).toHaveAttribute(
      'href',
      expect.stringContaining('wa.me/212661223344')
    );

    fireEvent.click(screen.getByTestId('topup-submit-btn'));
    await waitFor(() => {
      expect(onSubmitTopup).toHaveBeenCalledWith(
        expect.objectContaining({ packId: 'artisan', method: 'cashplus' })
      );
      expect(screen.getByTestId('topup-submitted-state')).toBeInTheDocument();
    });
  });

  it('TopupModal omits fake RIB / +212600000000 fallback and shows unconfigured notices when topup_instructions are empty', () => {
    render(
      <ProviderWalletTab
        lang="fr"
        uid="maalem_1"
        providerName="Maâlem Hassan"
        isCinVerified={true}
        wallet={SAMPLE_WALLET}
        ledger={[]}
        topupRequests={[]}
        onSubmitTopupRequest={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('select-pack-depart'));
    const modal = screen.getByTestId('topup-modal');
    expect(screen.getByTestId('topup-bank-unconfigured-notice')).toBeInTheDocument();
    expect(modal.textContent).not.toContain('230 780');
    expect(modal.textContent).not.toContain('212600000000');
    expect(screen.queryByTestId('topup-whatsapp-link')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('topup-method-cashplus'));
    expect(screen.getByTestId('topup-agency-unconfigured-notice')).toBeInTheDocument();
  });

  it('ProviderWalletTab mirrors RTL cleanly in Arabic mode', () => {
    render(
      <ProviderWalletTab
        lang="ar"
        uid="maalem_1"
        isCinVerified={true}
        wallet={SAMPLE_WALLET}
        ledger={SAMPLE_LEDGER}
        topupRequests={[]}
        onSubmitTopupRequest={vi.fn()}
      />
    );

    expect(screen.getByTestId('provider-wallet-tab')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('محفظة رصيد المعلم')).toBeInTheDocument();
  });

  it('MaskedLeadCard masks phone, shows 2/3 slots, confirms unlock with balance transition, and handles insufficient credits', async () => {
    const onUnlock = vi.fn().mockResolvedValue({});
    const onGoToWallet = vi.fn();
    const { rerender } = render(
      <MaskedLeadCard
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="maalem_1"
        job={SAMPLE_JOB}
        leadMeta={SAMPLE_LEAD_META}
        isDeepLinked={false}
        hasZonesConfigured={false}
        zoneEval={{ matches: true, reason: 'selected_neighborhood', distanceKm: 1 }}
        walletBalance={12}
        isCinVerified={true}
        isQuoting={false}
        onUnlockLead={onUnlock}
        onFlagUnreachable={vi.fn()}
        onGoToWallet={onGoToWallet}
        onOpenQuoteComposer={vi.fn()}
        onWithdrawProposal={vi.fn()}
      />
    );

    expect(screen.getByTestId('lead-masked-contact-lead_1')).toHaveTextContent('+212 6•• ••• •••');
    expect(screen.getByTestId('lead-phone-verified-badge-lead_1')).toBeInTheDocument();
    expect(screen.getByTestId('lead-slots-badge-lead_1')).toHaveTextContent('2/3');
    expect(screen.getByTestId('lead-cost-badge-lead_1')).toHaveTextContent('2');

    // Open inline unlock confirmation
    fireEvent.click(screen.getByTestId('lead-unlock-btn-lead_1'));
    expect(screen.getByTestId('lead-unlock-confirm-lead_1')).toHaveTextContent('12');
    expect(screen.getByTestId('lead-unlock-confirm-lead_1')).toHaveTextContent('10');

    fireEvent.click(screen.getByTestId('lead-confirm-unlock-btn-lead_1'));
    await waitFor(() => {
      expect(onUnlock).toHaveBeenCalledWith('lead_1');
    });

    // Insufficient credits state shows Recharge CTA
    rerender(
      <MaskedLeadCard
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="maalem_1"
        job={SAMPLE_JOB}
        leadMeta={SAMPLE_LEAD_META}
        isDeepLinked={false}
        hasZonesConfigured={false}
        zoneEval={{ matches: true, reason: 'selected_neighborhood', distanceKm: 1 }}
        walletBalance={1}
        isCinVerified={true}
        isQuoting={false}
        onUnlockLead={onUnlock}
        onFlagUnreachable={vi.fn()}
        onGoToWallet={onGoToWallet}
        onOpenQuoteComposer={vi.fn()}
        onWithdrawProposal={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('lead-unlock-btn-lead_1'));
    fireEvent.click(screen.getByTestId('lead-recharge-cta-lead_1'));
    expect(onGoToWallet).toHaveBeenCalledTimes(1);

    // Unlocked state reveals Call, WhatsApp, Express Quote, and Unreachable Flag
    const onFlag = vi.fn().mockResolvedValue({});
    rerender(
      <MaskedLeadCard
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="maalem_1"
        job={SAMPLE_JOB}
        leadMeta={{
          ...SAMPLE_LEAD_META,
          unlockedCount: 2,
          unlockedBy: ['other_maalem', 'maalem_1'],
          unlockedAtByUid: { maalem_1: new Date().toISOString() },
        }}
        unlockedContact={{
          clientId: 'client_1',
          clientName: 'Karim Tazi',
          clientPhone: '+212661445566',
          clientWhatsapp: '+212661445566',
          updatedAtIso: new Date().toISOString(),
        }}
        isDeepLinked={false}
        hasZonesConfigured={false}
        zoneEval={{ matches: true, reason: 'selected_neighborhood', distanceKm: 1 }}
        walletBalance={10}
        isCinVerified={true}
        isQuoting={false}
        onUnlockLead={onUnlock}
        onFlagUnreachable={onFlag}
        onOpenQuoteComposer={vi.fn()}
        onWithdrawProposal={vi.fn()}
      />
    );

    expect(screen.getByTestId('lead-unlocked-panel-lead_1')).toHaveTextContent('+212661445566');
    expect(screen.getByTestId('lead-call-btn-lead_1')).toHaveAttribute('href', 'tel:+212661445566');
    expect(screen.getByTestId('lead-whatsapp-btn-lead_1')).toHaveAttribute(
      'href',
      'https://wa.me/212661445566'
    );
    expect(screen.getByTestId('lead-express-quote-btn-lead_1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('lead-flag-unreachable-btn-lead_1'));
    await waitFor(() => {
      expect(onFlag).toHaveBeenCalledWith('lead_1');
    });
  });

  it('MaskedLeadCard omits leadPhoneVerifiedBadge when clientPhoneVerified is false', () => {
    render(
      <MaskedLeadCard
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="maalem_1"
        job={SAMPLE_JOB}
        leadMeta={{ ...SAMPLE_LEAD_META, clientPhoneVerified: false }}
        isDeepLinked={false}
        hasZonesConfigured={false}
        zoneEval={{ matches: true, reason: 'selected_neighborhood', distanceKm: 1 }}
        walletBalance={12}
        isCinVerified={true}
        isQuoting={false}
        onUnlockLead={vi.fn()}
        onFlagUnreachable={vi.fn()}
        onOpenQuoteComposer={vi.fn()}
        onWithdrawProposal={vi.fn()}
      />
    );

    expect(screen.queryByTestId('lead-phone-verified-badge-lead_1')).not.toBeInTheDocument();
    expect(screen.getByTestId('lead-unlock-btn-lead_1')).toBeInTheDocument();
  });

  it('FinanceCreditsModule approves top-ups and LeadsDispatchModule triggers lead credit refunds', async () => {
    const onApprove = vi.fn().mockResolvedValue({});
    const onReject = vi.fn().mockResolvedValue({});
    const onAdjust = vi.fn().mockResolvedValue({});
    const onRefund = vi.fn().mockResolvedValue({});

    const pendingReq: TopupRequest = {
      id: 'topup_1',
      uid: 'maalem_1',
      artisanRefCode: 'MK-4082A',
      providerName: 'Maâlem Hassan',
      packId: 'artisan',
      amountMAD: 250,
      creditsToGrant: 30,
      method: 'cashplus',
      receiptUrl: 'https://example.com/receipt.png',
      status: 'pending',
      createdAtIso: '2026-06-01T10:00:00.000Z',
      reviewedAtIso: null,
      reviewedBy: null,
    };

    const flaggedLead: LeadRecord = {
      ...SAMPLE_LEAD_META,
      unlockedCount: 2,
      unlockedBy: ['maalem_1', 'maalem_2'],
      unreachableFlags: ['maalem_1', 'maalem_2'],
    };

    const { unmount } = render(
      <FinanceCreditsModule
        lang="fr"
        topups={[pendingReq]}
        ledger={[]}
        wallets={[SAMPLE_WALLET]}
        walletsByUid={new Map([[SAMPLE_WALLET.uid, SAMPLE_WALLET]])}
        providers={[]}
        isBusy={false}
        onApproveTopup={onApprove}
        onRejectTopup={onReject}
        onAdjustWallet={onAdjust}
      />
    );

    expect(screen.getByTestId('admin-finance-module')).toHaveTextContent('MK-4082A');
    fireEvent.click(screen.getByTestId('approve-topup-topup_1'));
    await waitFor(() => {
      expect(onApprove).toHaveBeenCalledWith(pendingReq);
    });
    unmount();

    render(
      <LeadsDispatchModule
        lang="fr"
        leads={[flaggedLead]}
        providers={[]}
        isBusy={false}
        onFetchPrivateContact={vi.fn().mockResolvedValue(null)}
        onRefundLead={onRefund}
      />
    );

    fireEvent.click(screen.getByTestId('inspect-lead-lead_1'));
    fireEvent.click(screen.getByTestId('refund-lead-btn'));
    await waitFor(() => {
      expect(onRefund).toHaveBeenCalledWith('lead_1', expect.any(String));
    });
  });
});

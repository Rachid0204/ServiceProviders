import { createContext, use, useContext } from 'react';
import type { useJobPosts } from '../../hooks/useJobPosts.ts';
import type { useLeadAlerts } from '../../hooks/useLeadAlerts.ts';
import { MarketplaceContext } from './MarketplaceCompatContext.ts';

export interface JobsContextValue {
  openJobPosts: ReturnType<typeof useJobPosts>['openJobPosts'];
  myClientJobPosts: ReturnType<typeof useJobPosts>['myClientJobPosts'];
  myClientLeadsById: ReturnType<typeof useJobPosts>['myClientLeadsById'];
  myProposalsByJobId: ReturnType<typeof useJobPosts>['myProposalsByJobId'];
  jobActionError: string | null;
  clearJobActionError: () => void;
  createJobPost: ReturnType<typeof useJobPosts>['createJobPost'];
  cancelJobPost: ReturnType<typeof useJobPosts>['cancelJobPost'];
  submitJobProposal: ReturnType<typeof useJobPosts>['submitJobProposal'];
  withdrawJobProposal: ReturnType<typeof useJobPosts>['withdrawJobProposal'];
  rejectJobProposal: ReturnType<typeof useJobPosts>['rejectJobProposal'];
  acceptProposalAndCreateBooking: ReturnType<typeof useJobPosts>['acceptProposalAndCreateBooking'];
  confirmLeadCompletionAndReview: ReturnType<typeof useJobPosts>['confirmLeadCompletionAndReview'];
  providerLeadAlerts: ReturnType<typeof useLeadAlerts>['providerLeadAlerts'];
  lastLeadAlertDispatch: ReturnType<typeof useLeadAlerts>['lastLeadAlertDispatch'];
  clearLastLeadAlertDispatch: ReturnType<typeof useLeadAlerts>['clearLastLeadAlertDispatch'];
  markLeadAlertStatus: ReturnType<typeof useLeadAlerts>['markLeadAlertStatus'];
  toggleProviderWhatsappAlerts: ReturnType<typeof useLeadAlerts>['toggleProviderWhatsappAlerts'];
  sendTestWhatsAppAlert: ReturnType<typeof useLeadAlerts>['sendTestWhatsAppAlert'];
  openJobsCount: number;
}

export const JobsContext = createContext<JobsContextValue | null>(null);

export const EMPTY_JOBS_CONTEXT_VALUE: JobsContextValue = {
  openJobPosts: [],
  myClientJobPosts: [],
  myClientLeadsById: {},
  myProposalsByJobId: {},
  jobActionError: null,
  clearJobActionError: () => {},
  createJobPost: (async () => {}) as unknown as JobsContextValue['createJobPost'],
  cancelJobPost: (async () => {}) as unknown as JobsContextValue['cancelJobPost'],
  submitJobProposal: (async () => {}) as unknown as JobsContextValue['submitJobProposal'],
  withdrawJobProposal: (async () => {}) as unknown as JobsContextValue['withdrawJobProposal'],
  rejectJobProposal: (async () => {}) as unknown as JobsContextValue['rejectJobProposal'],
  acceptProposalAndCreateBooking: (async () => {}) as unknown as JobsContextValue['acceptProposalAndCreateBooking'],
  confirmLeadCompletionAndReview: (async () => {
    throw new Error('Not authenticated');
  }) as unknown as JobsContextValue['confirmLeadCompletionAndReview'],
  providerLeadAlerts: [],
  lastLeadAlertDispatch: null,
  clearLastLeadAlertDispatch: () => {},
  markLeadAlertStatus: (async () => {}) as unknown as JobsContextValue['markLeadAlertStatus'],
  toggleProviderWhatsappAlerts: (async () => {}) as unknown as JobsContextValue['toggleProviderWhatsappAlerts'],
  sendTestWhatsAppAlert: (async () => ({ ok: false })) as unknown as JobsContextValue['sendTestWhatsAppAlert'],
  openJobsCount: 0,
};

export function useJobsDomain(): JobsContextValue {
  const focused = useContext(JobsContext);
  if (focused) return focused;
  const legacy = use(MarketplaceContext);
  if (legacy) {
    return {
      openJobPosts: legacy.openJobPosts,
      myClientJobPosts: legacy.myClientJobPosts,
      myClientLeadsById: legacy.myClientLeadsById ?? {},
      myProposalsByJobId: legacy.myProposalsByJobId,
      jobActionError: legacy.jobActionError,
      clearJobActionError: legacy.clearJobActionError,
      createJobPost: legacy.createJobPost,
      cancelJobPost: legacy.cancelJobPost,
      submitJobProposal: legacy.submitJobProposal,
      withdrawJobProposal: legacy.withdrawJobProposal,
      rejectJobProposal: legacy.rejectJobProposal,
      acceptProposalAndCreateBooking: legacy.acceptProposalAndCreateBooking,
      confirmLeadCompletionAndReview:
        legacy.confirmLeadCompletionAndReview ??
        ((async () => {
          throw new Error('Not authenticated');
        }) as unknown as JobsContextValue['confirmLeadCompletionAndReview']),
      providerLeadAlerts: legacy.providerLeadAlerts ?? [],
      lastLeadAlertDispatch: legacy.lastLeadAlertDispatch ?? null,
      clearLastLeadAlertDispatch: legacy.clearLastLeadAlertDispatch ?? (() => {}),
      markLeadAlertStatus:
        legacy.markLeadAlertStatus ??
        ((async () => {}) as unknown as JobsContextValue['markLeadAlertStatus']),
      toggleProviderWhatsappAlerts:
        legacy.toggleProviderWhatsappAlerts ??
        ((async () => {}) as unknown as JobsContextValue['toggleProviderWhatsappAlerts']),
      sendTestWhatsAppAlert:
        legacy.sendTestWhatsAppAlert ??
        ((async () => ({ ok: false })) as unknown as JobsContextValue['sendTestWhatsAppAlert']),
      openJobsCount: legacy.openJobsCount,
    };
  }
  throw new Error('useJobsDomain must be used inside MarketplaceProvider');
}

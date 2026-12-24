import { loadPublicSettings } from '../../config/features';
import { todayInSaoPaulo } from '../../lib/timezone';
import { listMyProposals, listOpenRequests } from '../../services/proMarketplace';
import { serviceCommissionOptions } from '../../services/serviceCommission';

/** What both request screens read. */
export const loadRequests = async (providerId: string) => {
  const [requests, proposals, settings, commissionOptions] = await Promise.all([
    listOpenRequests(),
    listMyProposals(providerId),
    loadPublicSettings(),
    serviceCommissionOptions(),
  ]);
  return {
    requests,
    proposals,
    limit: settings.proposalLimit,
    today: todayInSaoPaulo(),
    recurringOccupations: new Set(commissionOptions.filter(option => option.charging_enabled && option.accepted_at && option.applies_from &&
      Date.parse(option.applies_from) <= Date.now()).map(option => option.occupation_slug)),
  };
};

export type RequestsData = Awaited<ReturnType<typeof loadRequests>>;

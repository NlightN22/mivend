import type { NavigationGuard } from 'vue-router';
import { partnerConditionsToUrl, toggleUnassignedCondition } from '../api/partnersList';
import { useAuthStore } from '../stores/auth';
import { REGISTRY_RIGHT } from '../utils/counterpartyRegistry';

// Without the registry right an old list address leads to partners, for callers who can read them.
export const counterpartyRegistryGuard: NavigationGuard = to => {
    const auth = useAuthStore();
    if (auth.authStatus === 'unknown' || auth.hasPermission(REGISTRY_RIGHT)) return true;
    if (!auth.hasPermission('ReadPartners')) return '/';
    if (to.query.managerId !== '__unassigned__') return '/partners';
    const pfilters = partnerConditionsToUrl(toggleUnassignedCondition([]));
    return { path: '/partners', query: { pfilters } };
};

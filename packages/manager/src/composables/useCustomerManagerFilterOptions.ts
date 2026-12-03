import { fetchManagerLookup, formatManagerName } from '../api/counterpartyPortalAccess';
import { sharedFilterOptions } from './sharedFilterOptions';

export const useCustomerManagerFilterOptions = sharedFilterOptions(
    'customer managers',
    async () => {
        const lookup = await fetchManagerLookup();
        const byErpId = new Map<string, string>();
        for (const u of lookup.erpUsers) byErpId.set(u.erpId, formatManagerName(u.erpId, lookup));
        for (const a of lookup.administrators) if (a.erpId) byErpId.set(a.erpId, a.name);
        return [...byErpId]
            .map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label));
    },
);

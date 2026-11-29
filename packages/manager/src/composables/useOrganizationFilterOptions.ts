import { fetchOrganizations } from '../api/organizations';
import { sharedFilterOptions } from './sharedFilterOptions';

// Organizations are a handful of legal entities; the id is what the lists filter by.
export const useOrganizationFilterOptions = sharedFilterOptions('organizations', async () =>
    (await fetchOrganizations())
        .map(o => ({ value: o.id, label: o.legalName }))
        .sort((a, b) => a.label.localeCompare(b.label)),
);

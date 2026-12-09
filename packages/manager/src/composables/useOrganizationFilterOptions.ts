import { fetchOrganizations } from '../api/organizations';
import { sharedFilterOptions } from './sharedFilterOptions';

const sorted = (list: { value: string; label: string }[]): { value: string; label: string }[] =>
    list.sort((a, b) => a.label.localeCompare(b.label));

// Organizations are a handful of legal entities; the id is what the lists filter by.
export const useOrganizationFilterOptions = sharedFilterOptions('organizations', async () =>
    sorted((await fetchOrganizations()).map(o => ({ value: o.id, label: o.legalName }))),
);

// Lists that store the organization as its legal name filter by that name.
export const useOrganizationNameFilterOptions = sharedFilterOptions(
    'organization names',
    async () =>
        sorted((await fetchOrganizations()).map(o => ({ value: o.legalName, label: o.legalName }))),
);

// Lists that store the ERP id of the organization (contracts) filter by it.
export const useOrganizationErpFilterOptions = sharedFilterOptions(
    'organization ERP ids',
    async () =>
        sorted((await fetchOrganizations()).map(o => ({ value: o.erpId, label: o.legalName }))),
);

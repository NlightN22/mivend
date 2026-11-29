import { fetchBranchOptions } from '../api/branchSettings';
import { sharedFilterOptions } from './sharedFilterOptions';

export const useBranchFilterOptions = sharedFilterOptions('branches', async () =>
    (await fetchBranchOptions()).map(b => ({ value: b.id, label: b.name })),
);

import { fetchManagerOptions } from '../api/orders';
import { sharedFilterOptions } from './sharedFilterOptions';

// Administrators are filtered by their id, the name is display only.
export const useManagerFilterOptions = sharedFilterOptions('managers', async () =>
    (await fetchManagerOptions()).map(m => ({ value: m.id, label: m.name })),
);

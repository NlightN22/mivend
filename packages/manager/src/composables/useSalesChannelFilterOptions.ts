import { fetchSalesChannels } from '../api/salesChannels';
import { sharedFilterOptions } from './sharedFilterOptions';

// Every channel, inactive ones too: old territories keep theirs, and the filter is by id.
export const useSalesChannelFilterOptions = sharedFilterOptions('sales channels', async () =>
    (await fetchSalesChannels()).map(c => ({ value: c.id, label: c.name })),
);

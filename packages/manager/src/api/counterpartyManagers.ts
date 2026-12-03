import type { FilterOption } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';
import { adminApi } from './client';
import { CounterpartyManagerOptionsDocument } from './generated/graphql';

// The managers the caller's counterparties really have, by ERP id; names are display only.
export async function fetchCounterpartyManagerOptions(): Promise<FilterOption[]> {
    const data = await adminApi(CounterpartyManagerOptionsDocument, {});
    return data.counterpartyManagerOptions.map(m => ({ value: m.erpId, label: m.name }));
}

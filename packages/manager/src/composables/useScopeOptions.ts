import { computed, ref, type ComputedRef, type Ref } from 'vue';
import type { FilterOption } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { useI18n } from 'vue-i18n';
import { ENTITY_FILTERS } from '../api/entityFilterRegistry';
import { fetchScopeValues } from '../api/scopeValueSources';
import type { ScopeValue } from '../utils/scopeDraft';
import type { SliceInput } from '../utils/scopeSlices';
import { sharedFilterOptions } from './sharedFilterOptions';

const directoryOptions = (name: string, sliceKey: string) =>
    sharedFilterOptions(name, async () =>
        (await fetchScopeValues(sliceKey, '')).map(v => ({ value: v.id, label: v.label })),
    );
const useManagerValues = directoryOptions('scope managers', 'counterparty.manager');
const useChannelValues = directoryOptions('scope channels', 'counterparty.channel');
const usePriceTypeValues = directoryOptions('scope price types', 'counterparty.priceType');

const listed = (use: () => Ref<FilterOption[]>): ComputedRef<ScopeValue[]> => {
    const list = use();
    return computed(() => list.value.map(o => ({ id: String(o.value), label: o.label })));
};

const branchOptions = (): (() => ScopeValue[]) => {
    const source = ENTITY_FILTERS.branch.source;
    if (source.kind !== 'options') throw new Error('branch has no option list');
    const list = source.options();
    return () => list.value.map(o => ({ id: String(o.value), label: o.label }));
};

// The short dictionaries a slice picks from; null means the slice is searched instead.
export function useScopeOptions(input: SliceInput): ComputedRef<ScopeValue[]> | null {
    const { t } = useI18n();
    switch (input) {
        case 'branch':
            return computed(branchOptions());
        case 'manager':
            return listed(useManagerValues);
        case 'channel':
            return listed(useChannelValues);
        case 'priceType':
            return listed(usePriceTypeValues);
        case 'partnerStatus':
            return computed(() =>
                ['active', 'inactive'].map(id => ({ id, label: t(`scopeBuilder.status.${id}`) })),
            );
        default:
            return ref(null).value;
    }
}

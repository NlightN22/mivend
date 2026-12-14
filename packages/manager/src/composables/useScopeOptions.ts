import { computed, ref, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { ENTITY_FILTERS, type EntityKey } from '../api/entityFilterRegistry';
import { adminApi } from '../api/client';
import { PriceTypeOptionsDocument } from '../api/generated/graphql';
import type { ScopeValue } from '../utils/scopeDraft';
import type { SliceInput } from '../utils/scopeSlices';
import { sharedFilterOptions } from './sharedFilterOptions';

const usePriceTypeCodeOptions = sharedFilterOptions('price types', async () =>
    // A counterparty stores the code of its price type.
    (await adminApi(PriceTypeOptionsDocument)).priceTypes.map(p => ({
        value: p.code,
        label: p.name,
    })),
);

const registryOptions = (entity: EntityKey): (() => ScopeValue[]) => {
    const source = ENTITY_FILTERS[entity].source;
    if (source.kind !== 'options') throw new Error(`${entity} has no option list`);
    const list = source.options();
    return () => list.value.map(o => ({ id: String(o.value), label: o.label }));
};

// The short dictionaries a slice picks from; null means the slice is searched instead.
export function useScopeOptions(input: SliceInput): ComputedRef<ScopeValue[]> | null {
    const { t } = useI18n();
    switch (input) {
        case 'branch':
            return computed(registryOptions('branch'));
        case 'manager':
            return computed(registryOptions('customerManager'));
        case 'channel':
            return computed(registryOptions('salesChannel'));
        case 'priceType': {
            const list = usePriceTypeCodeOptions();
            return computed(() => list.value.map(o => ({ id: String(o.value), label: o.label })));
        }
        case 'partnerStatus':
            return computed(() =>
                ['active', 'inactive'].map(id => ({ id, label: t(`scopeBuilder.status.${id}`) })),
            );
        default:
            return ref(null).value;
    }
}

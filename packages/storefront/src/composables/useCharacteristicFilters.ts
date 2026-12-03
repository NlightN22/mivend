import { computed, type ComputedRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { CharacteristicFiltersLabels } from '@mivend/ui-kit';
import {
    toFields,
    toValues,
    type CharacteristicCondition,
    type CharacteristicField,
    type CharacteristicKindLike,
    type CharacteristicValue,
} from './characteristicFilters';
import type { FilterState } from './useProductList';

export interface CharacteristicFiltersView {
    fields: ComputedRef<CharacteristicField[]>;
    values: ComputedRef<Record<string, CharacteristicValue>>;
    labels: ComputedRef<CharacteristicFiltersLabels>;
    chipLabel: (condition: CharacteristicCondition) => string;
    onNumber: (key: string, min: number | null, max: number | null) => void;
    onBoolean: (key: string, value: boolean | null) => void;
    onText: (key: string, contains: string) => void;
}

export function useCharacteristicFilters(
    kinds: Ref<CharacteristicKindLike[]>,
    filters: Ref<FilterState>,
    setCharacteristic: (condition: CharacteristicCondition) => void,
    clearCharacteristic: (key: string) => void,
): CharacteristicFiltersView {
    const { t, n } = useI18n();
    const labels = computed(() => ({
        from: t('catalogFilters.characteristic.from'),
        to: t('catalogFilters.characteristic.to'),
        any: t('catalogFilters.characteristic.any'),
        yes: t('catalogFilters.characteristic.yes'),
        no: t('catalogFilters.characteristic.no'),
        contains: t('catalogFilters.characteristic.contains'),
    }));

    function chipLabel(c: CharacteristicCondition): string {
        if (c.kind === 'boolean') {
            const word = t(`catalogFilters.characteristic.${c.value ? 'yes' : 'no'}`);
            return `${c.key}: ${word}`;
        }
        if (c.kind === 'text') return `${c.key}: ${c.contains.trim()}`;
        const range = `${c.min == null ? '' : n(c.min)} – ${c.max == null ? '' : n(c.max)}`;
        return `${c.key}: ${range}`;
    }

    return {
        fields: computed(() => toFields(kinds.value)),
        values: computed(() => toValues(filters.value.characteristics ?? [])),
        labels,
        chipLabel,
        onNumber: (key, min, max) => setCharacteristic({ key, kind: 'number', min, max }),
        onBoolean: (key, value) =>
            value === null
                ? clearCharacteristic(key)
                : setCharacteristic({ key, kind: 'boolean', value }),
        onText: (key, contains) => setCharacteristic({ key, kind: 'text', contains }),
    };
}

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput, MvSelect, MvEntityActionButton } from '@mivend/ui-kit';
import type { CharacteristicKey } from '../../api/territoryProduct';
import {
    characteristicValid,
    emptyCharacteristic,
    MAX_CHARACTERISTICS,
    type CharacteristicDraft,
} from '../../api/territoryProductRules';

const props = defineProps<{ entries: CharacteristicDraft[]; keys: CharacteristicKey[] }>();
const emit = defineEmits<{ 'update:entries': [value: CharacteristicDraft[]] }>();
const { t } = useI18n();

const keyOptions = computed(() => [
    { value: '', label: t('territoryProduct.range.characteristic.choose') },
    ...props.keys.map(k => ({ value: k.key, label: k.key })),
]);
const yesNo = computed(() => [
    { value: '', label: t('territoryProduct.range.characteristic.choose') },
    { value: 'yes', label: t('territoryProduct.range.characteristic.yes') },
    { value: 'no', label: t('territoryProduct.range.characteristic.no') },
]);
const change = (at: number, next: Partial<CharacteristicDraft>): void =>
    emit(
        'update:entries',
        props.entries.map((e, i) => (i === at ? { ...e, ...next } : e)),
    );
function pickKey(at: number, key: string): void {
    const kind = props.keys.find(k => k.key === key)?.kind ?? '';
    change(at, { ...emptyCharacteristic(), key, kind });
}
const boolText = (value: boolean | null): string => (value === null ? '' : value ? 'yes' : 'no');
const range = (at: number): string => {
    const k = props.keys.find(item => item.key === props.entries[at].key);
    return k && k.min !== null && k.max !== null ? `${k.min}–${k.max}` : '';
};
</script>

<template>
    <div class="rule-characteristics">
        <div v-for="(entry, at) in entries" :key="at" class="rule-characteristics__row">
            <MvSelect
                :model-value="entry.key"
                :options="keyOptions"
                :title="t('territoryProduct.range.characteristic.label')"
                @update:model-value="pickKey(at, String($event))"
            />
            <MvInput
                v-if="entry.kind === 'text'"
                :model-value="entry.contains"
                :maxlength="200"
                :placeholder="t('territoryProduct.range.characteristic.contains')"
                @update:model-value="change(at, { contains: String($event) })"
            />
            <template v-else-if="entry.kind === 'number'">
                <MvInput
                    :model-value="entry.min"
                    inputmode="numeric"
                    :placeholder="t('territoryProduct.range.characteristic.min')"
                    @update:model-value="change(at, { min: String($event) })"
                />
                <MvInput
                    :model-value="entry.max"
                    inputmode="numeric"
                    :placeholder="t('territoryProduct.range.characteristic.max')"
                    @update:model-value="change(at, { max: String($event) })"
                />
            </template>
            <MvSelect
                v-else-if="entry.kind === 'boolean'"
                :model-value="boolText(entry.value)"
                :options="yesNo"
                @update:model-value="change(at, { value: $event === '' ? null : $event === 'yes' })"
            />
            <MvEntityActionButton
                size="sm"
                @click="
                    emit(
                        'update:entries',
                        entries.filter((_, i) => i !== at),
                    )
                "
                action="remove"
                :label="t('territoryProduct.range.characteristic.remove')"
            />
            <p v-if="entry.kind === 'number' && range(at)" class="rule-characteristics__hint">
                {{ t('territoryProduct.range.characteristic.range', { range: range(at) }) }}
            </p>
            <p v-if="entry.key && !characteristicValid(entry)" class="rule-characteristics__hint">
                {{ t(`territoryProduct.range.characteristic.incomplete.${entry.kind}`) }}
            </p>
        </div>
        <MvButton
            variant="secondary"
            size="sm"
            :disabled="entries.length >= MAX_CHARACTERISTICS"
            @click="emit('update:entries', [...entries, emptyCharacteristic()])"
            >{{ t('territoryProduct.range.characteristic.add') }}</MvButton
        >
    </div>
</template>

<style scoped>
.rule-characteristics {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.rule-characteristics__row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
}

.rule-characteristics__row > :not(.rule-characteristics__hint) {
    flex: 1 1 150px;
    min-width: 0;
}

.rule-characteristics__row > button {
    flex: 0 0 auto;
}

.rule-characteristics__hint {
    flex-basis: 100%;
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>

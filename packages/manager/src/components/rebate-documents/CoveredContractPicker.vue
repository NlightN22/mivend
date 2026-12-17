<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvInput } from '@mivend/ui-kit';
import { COVERED_CONTRACTS_CAP, type ContractCandidate } from '../../api/rebateDocuments';

const props = defineProps<{ candidates: ContractCandidate[]; modelValue: string[] }>();
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();
const { t } = useI18n();
const query = ref('');

const visible = computed(() => {
    const q = query.value.trim().toLowerCase();
    return q
        ? props.candidates.filter(c =>
              [c.number, c.name ?? '', c.counterpartyName].some(v => v.toLowerCase().includes(q)),
          )
        : props.candidates;
});
const groups = computed(() => {
    const byCounterparty = new Map<string, { name: string; items: ContractCandidate[] }>();
    for (const c of visible.value) {
        const group = byCounterparty.get(c.counterpartyId) ?? {
            name: c.counterpartyName,
            items: [],
        };
        group.items.push(c);
        byCounterparty.set(c.counterpartyId, group);
    }
    return [...byCounterparty.values()];
});

function toggle(id: string, on: boolean): void {
    emit(
        'update:modelValue',
        on ? [...props.modelValue, id] : props.modelValue.filter(v => v !== id),
    );
}
</script>

<template>
    <div class="picker">
        <MvInput v-model="query" :placeholder="t('rebateDocuments.covered.search')" />
        <p class="picker__count">
            {{
                t('rebateDocuments.covered.selected', {
                    count: modelValue.length,
                    cap: COVERED_CONTRACTS_CAP,
                })
            }}
        </p>
        <div v-for="group in groups" :key="group.name" class="picker__group">
            <h4 class="picker__counterparty">{{ group.name }}</h4>
            <MvCheckbox
                v-for="c in group.items"
                :key="c.contractId"
                :model-value="modelValue.includes(c.contractId)"
                :label="c.name ? `${c.number} · ${c.name}` : c.number"
                multiline
                @update:model-value="toggle(c.contractId, $event)"
            />
        </div>
    </div>
</template>

<style scoped>
.picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.picker__count {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.picker__group {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.picker__counterparty {
    margin: 4px 0 0;
    font-size: 13px;
    overflow-wrap: anywhere;
}
</style>

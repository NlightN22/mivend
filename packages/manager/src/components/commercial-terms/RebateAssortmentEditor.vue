<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import { searchFor } from '../../api/scopeValueSources';
import {
    ASSORTMENT_KINDS,
    itemKey,
    MAX_ASSORTMENT_ITEMS,
    type AssortmentForm,
    type AssortmentKind,
} from '../../utils/rebateAssortment';
import type { ScopeValue } from '../../utils/scopeDraft';
import ScopeValuePicker from '../scope-builder/ScopeValuePicker.vue';

const props = defineProps<{
    assortment: AssortmentForm;
    fieldId: (field: string) => string;
    errorOf: (field: string) => string;
}>();
const { t } = useI18n();
const kind = ref<AssortmentKind>('product');
const kinds = computed(() =>
    ASSORTMENT_KINDS.map(value => ({ value, label: t(`rebateAssortment.kind.${value}`) })),
);
const search = computed(() => searchFor(kind.value)!);

function add(picked: ScopeValue[]): void {
    for (const { id, label } of picked) {
        const known = props.assortment.items.some(i => i.kind === kind.value && i.entityId === id);
        if (known || props.assortment.items.length >= MAX_ASSORTMENT_ITEMS) continue;
        props.assortment.items.push({ kind: kind.value, entityId: id, erpId: null, name: label });
    }
}
const remove = (index: number): void => void props.assortment.items.splice(index, 1);
</script>

<template>
    <fieldset
        :id="fieldId('assortmentItems')"
        class="assortment-editor"
        data-testid="rebate-assortment-editor"
    >
        <legend>{{ t('rebateAssortment.items') }}</legend>
        <p class="assortment-editor__hint">
            {{ t('rebateAssortment.hint', { max: MAX_ASSORTMENT_ITEMS }) }}
        </p>
        <ul v-if="assortment.items.length" class="assortment-editor__list">
            <li v-for="(item, i) in assortment.items" :key="itemKey(item)">
                <span class="assortment-editor__kind">{{
                    t(`rebateAssortment.kind.${item.kind}`)
                }}</span>
                <span class="assortment-editor__name">{{ item.name }}</span>
                <MvButton variant="secondary" native-type="button" @click="remove(i)">{{
                    t('rebateAssortment.remove')
                }}</MvButton>
            </li>
        </ul>
        <MvFormField
            :label="t('rebateAssortment.kindLabel')"
            :error="errorOf('assortmentItems')"
            required
        >
            <p v-if="assortment.items.length >= MAX_ASSORTMENT_ITEMS">
                {{ t('rebateAssortment.full') }}
            </p>
            <div v-else class="assortment-editor__add">
                <MvSelect v-model="kind" :options="kinds" />
                <ScopeValuePicker
                    :key="kind"
                    :model-value="[]"
                    :search="search"
                    :placeholder="t(`rebateAssortment.search.${kind}`)"
                    @update:model-value="add"
                />
            </div>
        </MvFormField>
        <MvFormField
            :id="fieldId('assortmentTarget')"
            :label="t('rebateAssortment.target')"
            :error="errorOf('assortmentTarget')"
            required
        >
            <MvInput
                v-model="assortment.target"
                inputmode="numeric"
                :error="!!errorOf('assortmentTarget')"
            />
        </MvFormField>
    </fieldset>
</template>

<style scoped>
.assortment-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
}

.assortment-editor legend {
    padding: 0;
    font-weight: 600;
}

.assortment-editor__hint,
.assortment-editor__kind {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.assortment-editor__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
}

.assortment-editor__list li {
    display: flex;
    align-items: center;
    gap: 8px;
}

.assortment-editor__name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}

.assortment-editor__add {
    display: grid;
    grid-template-columns: minmax(0, 160px) minmax(0, 1fr);
    align-items: start;
    gap: 8px;
}

@media (max-width: 640px) {
    .assortment-editor__add {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>

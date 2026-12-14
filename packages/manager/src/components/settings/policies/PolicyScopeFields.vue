<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvSelect } from '@mivend/ui-kit';
import { searchPolicyGroups, searchPolicyPartners } from '../../../api/commercialPolicies';
import type { RangeFacetValue } from '../../../api/territoryProduct';
import type { PolicyForm } from '../../../utils/commercialPolicyForm';
import FacetValuePicker from '../../pickers/FacetValuePicker.vue';
import RangeSearchPicker from '../../territories/RangeSearchPicker.vue';

defineProps<{ errors: Record<string, string> }>();
const form = defineModel<PolicyForm>({ required: true });
const { t } = useI18n();

const options = (values: string[], prefix: string) =>
    values.map(value => ({ value, label: t(`commercialPolicies.${prefix}.${value}`) }));

function remember(found: Array<{ id: string; label: string }>): void {
    for (const option of found) form.value.names[option.id] = option.label;
}
const rememberValues = (found: RangeFacetValue[]): void =>
    remember(found.map(v => ({ id: v.id, label: v.label })));

function setCustomerKind(kind: string): void {
    form.value.customerKind = kind;
    form.value.customerIds = [];
}
</script>

<template>
    <div class="policy-scope">
        <MvFormField :label="t('commercialPolicies.form.customers')" :error="errors.customers">
            <MvSelect
                :model-value="form.customerKind"
                :options="options(['all', 'partners', 'counterparty-groups'], 'customerKind')"
                @update:model-value="setCustomerKind"
            />
        </MvFormField>
        <RangeSearchPicker
            v-if="form.customerKind !== 'all'"
            :key="form.customerKind"
            v-model="form.customerIds"
            :names="form.names"
            :search="form.customerKind === 'partners' ? searchPolicyPartners : searchPolicyGroups"
            :placeholder="t(`commercialPolicies.form.search.${form.customerKind}`)"
            @found="remember"
        />
        <MvFormField :label="t('commercialPolicies.form.products')" :error="errors.products">
            <MvSelect
                v-model="form.productKind"
                :options="options(['all', 'facet-values'], 'productKind')"
            />
        </MvFormField>
        <FacetValuePicker
            v-if="form.productKind === 'facet-values'"
            v-model="form.facetValueIds"
            :names="form.names"
            :initial-facet="null"
            @found="rememberValues"
            @remove="form.productKind = 'all'"
        />
    </div>
</template>

<style scoped>
.policy-scope {
    display: flex;
    flex-direction: column;
    gap: 12px;
}
</style>

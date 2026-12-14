<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect } from '@mivend/ui-kit';
import { searchPolicyGroups, searchPolicyPartners } from '../../../api/commercialPolicies';
import type { RangeFacetValue } from '../../../api/territoryProduct';
import { useAuthStore } from '../../../stores/auth';
import type { PolicyForm } from '../../../utils/commercialPolicyForm';
import {
    canSearchScope,
    lockedScopeKinds,
    offeredScopeKinds,
} from '../../../utils/policyScopeAccess';
import FacetValuePicker from '../../pickers/FacetValuePicker.vue';
import RangeChips from '../../territories/RangeChips.vue';
import RangeSearchPicker from '../../territories/RangeSearchPicker.vue';

defineProps<{ errors: Record<string, string> }>();
const form = defineModel<PolicyForm>({ required: true });
const { t } = useI18n();
const auth = useAuthStore();
const has = (name: string): boolean => auth.hasPermission(name);
const saved = { ...form.value };
const locked = computed(() => lockedScopeKinds(has));
const customerKinds = computed(() =>
    offeredScopeKinds(['all', 'partners', 'counterparty-groups'], saved.customerKind, has),
);
const productKinds = computed(() =>
    offeredScopeKinds(['all', 'facet-values'], saved.productKind, has),
);
const chips = (ids: string[]) => ids.map(id => ({ id, label: form.value.names[id] ?? `#${id}` }));
const without = (ids: string[], removed: string): string[] => ids.filter(id => id !== removed);

const options = (values: string[], prefix: string) =>
    values.map(value => ({ value, label: t(`commercialPolicies.${prefix}.${value}`) }));

function remember(found: Array<{ id: string; label: string }>): void {
    for (const option of found) form.value.names[option.id] = option.label;
}
const rememberValues = (found: RangeFacetValue[]): void =>
    remember(found.map(v => ({ id: v.id, label: v.label })));

function setCustomerKind(kind: string): void {
    form.value.customerKind = kind;
    form.value.customerIds = kind === saved.customerKind ? [...saved.customerIds] : [];
}
</script>

<template>
    <div class="policy-scope">
        <MvFormField :label="t('commercialPolicies.form.customers')" :error="errors.customers">
            <MvSelect
                :model-value="form.customerKind"
                :options="options(customerKinds, 'customerKind')"
                @update:model-value="setCustomerKind"
            />
        </MvFormField>
        <RangeChips
            v-if="!canSearchScope(form.customerKind, has)"
            :items="chips(form.customerIds)"
            @remove="form.customerIds = without(form.customerIds, $event)"
        />
        <RangeSearchPicker
            v-else-if="form.customerKind !== 'all'"
            :key="form.customerKind"
            v-model="form.customerIds"
            :names="form.names"
            :search="form.customerKind === 'partners' ? searchPolicyPartners : searchPolicyGroups"
            :placeholder="t(`commercialPolicies.form.search.${form.customerKind}`)"
            @found="remember"
        />
        <MvFormField :label="t('commercialPolicies.form.products')" :error="errors.products">
            <MvSelect v-model="form.productKind" :options="options(productKinds, 'productKind')" />
        </MvFormField>
        <RangeChips
            v-if="form.productKind === 'facet-values' && !canSearchScope(form.productKind, has)"
            :items="chips(form.facetValueIds)"
            @remove="form.facetValueIds = without(form.facetValueIds, $event)"
        />
        <FacetValuePicker
            v-else-if="form.productKind === 'facet-values'"
            v-model="form.facetValueIds"
            :names="form.names"
            :initial-facet="null"
            @found="rememberValues"
            @remove="form.productKind = 'all'"
        />
        <MvNotice v-if="locked.length" variant="info" data-testid="policy-scope-locked">
            <div v-for="kind in locked" :key="kind">
                {{ t(`commercialPolicies.locked.${kind}`) }}
            </div>
        </MvNotice>
    </div>
</template>

<style scoped>
.policy-scope {
    display: flex;
    flex-direction: column;
    gap: 12px;
}
</style>

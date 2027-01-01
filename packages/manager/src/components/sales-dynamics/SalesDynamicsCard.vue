<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import type { SalesDynamicsSubject } from '../../api/salesDynamics';
import { searchBrands, type RangeOption } from '../../api/territoryProduct';
import { useSalesDynamics } from '../../composables/useSalesDynamics';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';
import SalesDynamicsCardBody from './SalesDynamicsCardBody.vue';

const props = defineProps<{ subject: SalesDynamicsSubject; id: string }>();
const { t } = useI18n();

const brandIds = ref<string[]>([]);
const brandNames = ref<Record<string, string>>({});
const chosenNames = computed(() => brandIds.value.map(id => brandNames.value[id] ?? id));
const idRef = computed(() => props.id);
const { card, loading, failed } = useSalesDynamics(props.subject, idRef, chosenNames);

const remember = (options: RangeOption[]): void => {
    for (const option of options) brandNames.value[option.id] = option.label;
};
</script>

<template>
    <MvPanel :title="t('salesDynamics.title')" data-testid="sales-dynamics">
        <SalesDynamicsCardBody :card="card" :loading="loading" :failed="failed" />
        <div class="sd-brands">
            <p class="sd-note">{{ t('salesDynamics.brandHint') }}</p>
            <RangeSearchPicker
                v-model="brandIds"
                :names="brandNames"
                :search="searchBrands"
                :placeholder="t('salesDynamics.brandSearch')"
                @found="remember"
            />
        </div>
    </MvPanel>
</template>

<style scoped>
.sd-brands {
    margin-top: 16px;
}
.sd-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPopover, MvSelect } from '@mivend/ui-kit';
import { DYNAMICS_PERIODS, type SalesDynamicsSubject } from '../../api/salesDynamics';
import { searchBrands, type RangeOption } from '../../api/territoryProduct';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';

const props = defineProps<{ subject: SalesDynamicsSubject }>();
const period = defineModel<number>('period', { required: true });
const brandIds = defineModel<string[]>('brandIds', { default: () => [] });
const names = defineModel<Record<string, string>>('names', { default: () => ({}) });
const { t } = useI18n();

const open = ref(false);
const periodValue = computed({
    get: () => String(period.value),
    set: (value: string) => (period.value = Number(value)),
});
const options = DYNAMICS_PERIODS.map(n => ({
    value: String(n),
    label: t('salesDynamics.periodMonths', { n }),
}));
const brandLabel = computed(() =>
    brandIds.value.length
        ? t('salesDynamics.brandsChosen', { n: brandIds.value.length })
        : t('salesDynamics.allBrands'),
);
const withBrands = computed(() => props.subject !== 'own');
const remember = (found: RangeOption[]): void => {
    for (const option of found) names.value = { ...names.value, [option.id]: option.label };
};
</script>

<template>
    <header class="sd-header">
        <h2 class="sd-header__title">{{ t('salesDynamics.title') }}</h2>
        <div class="sd-header__controls">
            <div class="sd-header__control" :title="t('salesDynamics.period')">
                <MvSelect v-model="periodValue" :options="options" />
            </div>
            <MvPopover v-if="withBrands" v-model:open="open" :width="320" placement="bottom-end">
                <template #trigger>
                    <MvButton variant="secondary" class="sd-header__brands">{{
                        brandLabel
                    }}</MvButton>
                </template>
                <RangeSearchPicker
                    v-model="brandIds"
                    :names="names"
                    :search="searchBrands"
                    :placeholder="t('salesDynamics.brandSearch')"
                    @found="remember"
                />
            </MvPopover>
        </div>
    </header>
</template>

<style scoped>
.sd-header {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}
.sd-header__title {
    margin: 0;
    color: var(--app-text-deep);
    font-size: 20px;
}
.sd-header__controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
.sd-header__control {
    min-width: 150px;
}
.sd-header__brands {
    min-width: 150px;
}
</style>

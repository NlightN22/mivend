<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvPanel, MvPermissionButton, MvSelect } from '@mivend/ui-kit';
import { useCreatePlanTerritories } from '../../composables/useCreatePlanTerritories';
import { useSalesPlanCapabilities } from '../../composables/useSalesPlanCapabilities';
import SalesPlanCompanyForm from './SalesPlanCompanyForm.vue';
import SalesPlanCreateForm from './SalesPlanCreateForm.vue';

type Level = 'company' | 'territory';

const props = defineProps<{ territoryId?: string }>();
const { t } = useI18n();
const { canCreate, canCreateCompany, loaded } = useSalesPlanCapabilities();
const territories = useCreatePlanTerritories();
const level = ref<Level | null>(props.territoryId ? 'territory' : null);
const territoryId = ref(props.territoryId ?? '');
const territoryOptions = computed(() => [
    { value: '', label: t('salesPlansChain.level.territoryPlaceholder') },
    ...territories.options.value,
]);
</script>

<template>
    <div class="plan-wizard">
        <MvPanel :title="t('salesPlansChain.level.title')">
            <p class="plan-wizard__hint">{{ t('salesPlansChain.level.hint') }}</p>
            <div class="plan-wizard__levels">
                <MvPermissionButton
                    :variant="level === 'company' ? 'primary' : 'secondary'"
                    :allowed="canCreateCompany || !loaded"
                    :reason="t('salesPlansChain.level.companyNoRight')"
                    @click="level = 'company'"
                    >{{ t('salesPlansChain.level.company') }}</MvPermissionButton
                >
                <MvPermissionButton
                    :variant="level === 'territory' ? 'primary' : 'secondary'"
                    :allowed="canCreate || !loaded"
                    :reason="t('salesPlansChain.level.territoryNoRight')"
                    @click="level = 'territory'"
                    >{{ t('salesPlansChain.level.territory') }}</MvPermissionButton
                >
            </div>
            <MvFormField
                v-if="level === 'territory'"
                :label="t('salesPlans.create.territory')"
                required
            >
                <MvNotice v-if="territories.failed.value" variant="warning">{{
                    t('salesPlansChain.level.territoriesFailed')
                }}</MvNotice>
                <MvNotice
                    v-else-if="!territories.loading.value && !territories.options.value.length"
                    variant="info"
                    >{{ t('salesPlansChain.level.noTerritories') }}</MvNotice
                >
                <MvSelect v-else v-model="territoryId" :options="territoryOptions" />
            </MvFormField>
        </MvPanel>
        <SalesPlanCompanyForm v-if="level === 'company'" />
        <SalesPlanCreateForm
            v-else-if="level === 'territory' && territoryId"
            :key="territoryId"
            :territory-id="territoryId"
        />
    </div>
</template>

<style scoped>
.plan-wizard {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.plan-wizard__hint {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.plan-wizard__levels {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
}
</style>

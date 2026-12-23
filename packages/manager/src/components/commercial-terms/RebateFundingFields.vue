<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvFormField, MvInput } from '@mivend/ui-kit';
import { fundingToInput, type FundingForm } from '../../utils/rebateFunding';

defineProps<{ idPrefix: string; belowFloorNote?: string }>();
const form = defineModel<FundingForm>({ required: true });
const { t } = useI18n();
const invalid = computed(() =>
    fundingToInput(form.value) ? '' : t('rebatePages.funding.invalid'),
);
</script>

<template>
    <fieldset class="funding" data-testid="rebate-funding">
        <legend class="funding__title">{{ t('rebatePages.funding.title') }}</legend>
        <MvCheckbox
            v-model="form.belowFloorAllowed"
            :label="t('rebatePages.funding.belowFloor')"
            data-testid="rebate-below-floor"
        />
        <p class="funding__hint">{{ t('rebatePages.funding.belowFloorHint') }}</p>
        <p v-if="belowFloorNote" class="funding__hint">{{ belowFloorNote }}</p>
        <div class="funding__shares">
            <MvFormField
                :id="`${idPrefix}-own`"
                :label="t('rebatePages.funding.own')"
                :error="invalid"
            >
                <MvInput v-model="form.fundingOwn" :error="!!invalid" inputmode="decimal" />
            </MvFormField>
            <MvFormField
                :id="`${idPrefix}-supplier`"
                :label="t('rebatePages.funding.supplier')"
                :error="invalid"
            >
                <MvInput v-model="form.fundingSupplier" :error="!!invalid" inputmode="decimal" />
            </MvFormField>
        </div>
        <p class="funding__hint">{{ t('rebatePages.funding.hint') }}</p>
    </fieldset>
</template>

<style scoped>
.funding {
    display: grid;
    gap: 12px;
    border: 0;
    padding: 0;
    margin: 0;
}

.funding__title {
    font-weight: 600;
    padding: 0;
}

.funding__shares {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 12px;
}

.funding__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

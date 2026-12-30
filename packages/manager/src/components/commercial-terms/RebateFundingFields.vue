<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput } from '@mivend/ui-kit';
import { fundingSharesToInput, type FundingSharesForm } from '../../utils/rebateFunding';

defineProps<{ idPrefix: string }>();
const form = defineModel<FundingSharesForm>({ required: true });
const { t } = useI18n();
const invalid = computed(() =>
    fundingSharesToInput(form.value) ? '' : t('rebatePages.funding.invalid'),
);
const filled = computed(() => form.value.fundingOwn !== '' || form.value.fundingSupplier !== '');
</script>

<template>
    <details class="funding" data-testid="rebate-funding" :open="filled">
        <summary class="funding__title">{{ t('rebatePages.funding.title') }}</summary>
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
    </details>
</template>

<style scoped>
.funding__title {
    cursor: pointer;
    font-weight: 600;
}

.funding__shares {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 12px;
    margin-top: 12px;
}

.funding__hint {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

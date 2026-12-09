<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvModal, MvNotice } from '@mivend/ui-kit';
import type { ContractSettings, ContractView } from '../../api/contracts';
import { useContractRenewal } from '../../composables/useContractRenewal';
import { formatDay } from './contractFormat';

const props = defineProps<{ contract: ContractView; settings: ContractSettings }>();
const emit = defineEmits<{ close: []; renewed: [contract: ContractView] }>();
const { t } = useI18n();
const renewal = useContractRenewal(props.contract, props.settings);

async function confirm(): Promise<void> {
    const renewed = await renewal.submit();
    if (renewed) emit('renewed', renewed);
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t('contracts.renew.title', { number: contract.number })"
        @close="emit('close')"
    >
        <div class="renew">
            <p class="renew__current">
                {{ t('contracts.renew.current', { date: formatDay(contract.validTo) }) }}
            </p>
            <label class="renew__choice">
                <input v-model="renewal.mode.value" type="radio" value="months" />
                <span>
                    {{ t('contracts.renew.byMonths') }}
                    <small v-if="renewal.newEnd.value && renewal.mode.value === 'months'">
                        → {{ formatDay(renewal.newEnd.value) }}
                    </small>
                </span>
            </label>
            <label class="renew__choice">
                <input v-model="renewal.mode.value" type="radio" value="date" />
                <span>{{ t('contracts.renew.byDate') }}</span>
            </label>
            <MvFormField v-if="renewal.mode.value === 'date'" :label="t('contracts.renew.newEnd')">
                <MvDateField v-model="renewal.validTo.value" />
                <p class="renew__hint">{{ t('contracts.renew.newEndHint') }}</p>
            </MvFormField>
            <p class="renew__hint">
                {{ t('contracts.renew.maxHint', { months: settings.maxTermMonths }) }}
            </p>
            <MvNotice v-if="renewal.refusal.value" variant="warning" data-testid="renew-refusal">{{
                t(`contracts.renew.refusal.${renewal.refusal.value}`)
            }}</MvNotice>
            <MvNotice
                v-if="renewal.serverRefusal.value"
                variant="error"
                data-testid="renew-server-refusal"
                >{{ t(`contracts.renew.refusal.${renewal.serverRefusal.value}`) }}</MvNotice
            >
            <div class="renew__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.renew.cancel')
                }}</MvButton>
                <MvButton
                    :loading="renewal.saving.value"
                    :disabled="
                        Boolean(renewal.refusal.value) ||
                        (renewal.mode.value === 'date' && !renewal.validTo.value)
                    "
                    data-testid="renew-confirm"
                    @click="confirm"
                    >{{ t('contracts.renew.confirm') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.renew {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.renew__current {
    margin: 0;
    color: var(--el-text-color-secondary);
}

.renew__choice {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    cursor: pointer;
}

.renew__choice small {
    display: block;
    color: var(--el-text-color-secondary);
}

.renew__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.renew__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

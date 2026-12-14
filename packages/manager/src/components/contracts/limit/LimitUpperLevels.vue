<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import type { LimitChangePreviewView } from '../../../api/contractLimitChange';
import { partnerCreditLink, type MainContractState } from '../../../api/contractLimitUpperLevels';
import { formatDecimal } from '../contractFormat';

const props = defineProps<{
    upper: LimitChangePreviewView['upperLevels'];
    currency: string;
    mainState: MainContractState;
    mainTitle: string;
}>();
const emit = defineEmits<{ raiseMain: [contractId: string, days: number] }>();
const { t } = useI18n();

const main = computed(() => props.upper.mainContract);
const partner = computed(() => props.upper.partner);
const link = computed(() => (partner.value ? partnerCreditLink(partner.value) : null));
const mainMissing = computed(
    () =>
        props.upper.daysBlock === 'NO_MAIN_CONTRACT' ||
        (main.value !== null && props.mainState === 'unavailable'),
);
</script>

<template>
    <div class="upper" data-testid="limit-upper-levels">
        <p v-if="mainMissing">{{ t('contracts.limit.upper.mainUnavailable') }}</p>
        <p v-else-if="upper.daysBlock === 'MAIN_LOWERED'">
            {{ t('contracts.limit.upper.mainLowered') }}
        </p>
        <template v-else-if="main">
            <p>{{ t('contracts.limit.upper.mainRaise', { name: mainTitle }) }}</p>
            <MvButton
                size="sm"
                variant="secondary"
                data-testid="limit-raise-main"
                @click="emit('raiseMain', main.contractId, main.requiredDebtDays)"
                >{{
                    t(
                        mainState === 'added'
                            ? 'contracts.limit.upper.mainSet'
                            : 'contracts.limit.upper.mainAdd',
                        { days: main.requiredDebtDays },
                    )
                }}</MvButton
            >
        </template>
        <template v-if="partner">
            <p>
                <strong>{{ t('contracts.limit.upper.partnerFirst') }}</strong>
            </p>
            <p v-if="partner.requiredAmount !== null || partner.requiredTermDays !== null">
                {{ t('contracts.limit.upper.partnerNeed') }}
                <span v-if="partner.requiredAmount !== null" data-testid="limit-partner-amount">{{
                    t('contracts.limit.upper.needAmount', {
                        amount: formatDecimal(partner.requiredAmount, currency),
                    })
                }}</span>
                <span v-if="partner.requiredTermDays !== null" data-testid="limit-partner-days">{{
                    t('contracts.limit.upper.needDays', { days: partner.requiredTermDays })
                }}</span>
            </p>
            <p v-if="partner.openRequestNumber" data-testid="limit-partner-open">
                {{ t('contracts.limit.upper.partnerOpen', { number: partner.openRequestNumber }) }}
            </p>
            <p v-else-if="partner.blockedBy" data-testid="limit-partner-blocked">
                {{ t(`contracts.limit.upper.blocked.${partner.blockedBy}`) }}
            </p>
            <RouterLink
                v-else-if="link"
                :to="link"
                target="_blank"
                class="upper__link"
                data-testid="limit-partner-link"
                >{{ t('contracts.limit.upper.openPartner') }}</RouterLink
            >
        </template>
    </div>
</template>

<style scoped>
.upper {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    margin-top: 8px;
}

.upper p {
    margin: 0;
}

.upper__link {
    color: inherit;
    font-weight: 600;
}
</style>

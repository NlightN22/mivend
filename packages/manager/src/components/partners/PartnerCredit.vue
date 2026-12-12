<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvInDevelopment,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { hasNoCreditFigures } from '../../api/partnerCreditView';
import { useCurrency } from '../../composables/useCurrency';
import { usePartnerCredit } from '../../composables/usePartnerCredit';
import { formatDecimal } from '../contracts/contractFormat';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const { currencyCode } = useCurrency();
const credit = usePartnerCredit(toRef(props, 'partnerId'));
const marked = ['used', 'available', 'overdue', 'percent', 'basis'] as const;
</script>

<template>
    <MvPanel data-testid="partner-credit">
        <h2 class="partner-credit__title">{{ t('partners.credit.title') }}</h2>
        <MvSkeleton v-if="credit.loading.value" />
        <MvErrorState
            :retry-label="t('common.retry')"
            v-else-if="credit.failed.value || !credit.figures.value"
            :title="t('partners.credit.loadFailedTitle')"
            :message="t('partners.credit.loadFailedMessage')"
            @retry="credit.load"
        />
        <template v-else>
            <MvStatusBadge
                v-if="hasNoCreditFigures(credit.figures.value)"
                variant="neutral"
                data-testid="partner-credit-state"
                >{{ t('partners.view.finance.state.notSet') }}</MvStatusBadge
            >
            <dl class="partner-credit__grid">
                <div>
                    <dt>{{ t('partners.credit.limit') }}</dt>
                    <dd data-testid="partner-credit-limit">
                        <template v-if="credit.figures.value.amount !== null">{{
                            formatDecimal(credit.figures.value.amount, currencyCode)
                        }}</template>
                        <span v-else class="partner-credit__unset">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
                <div>
                    <dt>{{ t('partners.credit.term') }}</dt>
                    <dd data-testid="partner-credit-term">
                        <template v-if="credit.figures.value.termDays !== null">{{
                            t('partners.credit.days', { n: credit.figures.value.termDays })
                        }}</template>
                        <span v-else class="partner-credit__unset">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
                <div v-for="key in marked" :key="key" :data-testid="`partner-credit-${key}`">
                    <dt>{{ t(`partners.view.finance.${key}`) }}</dt>
                    <dd><MvInDevelopment :badge="t('common.inDevelopment')" /></dd>
                </div>
            </dl>
            <div class="partner-credit__actions">
                <template v-for="key in ['changeLimit', 'changeTerm', 'createApproval']" :key="key">
                    <MvButton
                        variant="secondary"
                        native-type="button"
                        disabled
                        :title="t('partners.view.finance.changeHint')"
                        :aria-label="`${t(`partners.view.finance.${key}`)}. ${t('partners.view.finance.changeHint')}`"
                        >{{ t(`partners.view.finance.${key}`) }}</MvButton
                    >
                </template>
                <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
            </div>
            <MvNotice variant="info">{{ t('partners.credit.hint') }}</MvNotice>
        </template>
    </MvPanel>
</template>

<style scoped>
.partner-credit__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-credit__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 12px 16px;
    margin: 12px 0;
}

.partner-credit__grid dt {
    font-size: 13px;
    color: var(--app-text-grey);
}

.partner-credit__grid dd {
    margin: 4px 0 0;
    font-size: 18px;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.partner-credit__unset {
    color: var(--app-text-grey);
    font-weight: 400;
}

.partner-credit__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
}
</style>

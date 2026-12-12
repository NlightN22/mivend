<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import { usePartnerCredit } from '../../composables/usePartnerCredit';
import { formatDecimal } from '../contracts/contractFormat';

const props = defineProps<{ partnerId: string; financeLink: RouteLocationRaw }>();
const { t } = useI18n();
const { currencyCode } = useCurrency();
const credit = usePartnerCredit(toRef(props, 'partnerId'));
</script>

<template>
    <MvPanel
        :title="t('partners.view.overview.credit.title')"
        data-testid="partner-overview-credit"
    >
        <MvSkeleton v-if="credit.loading.value" />
        <p v-else-if="credit.failed.value || !credit.figures.value" class="overview-credit__hint">
            {{ t('partners.credit.loadFailedMessage') }}
        </p>
        <template v-else>
            <dl class="overview-credit__grid">
                <div>
                    <dt>{{ t('partners.view.overview.credit.limit') }}</dt>
                    <dd data-testid="overview-credit-limit">
                        <template v-if="credit.figures.value.amount !== null">{{
                            formatDecimal(credit.figures.value.amount, currencyCode)
                        }}</template>
                        <span v-else class="overview-credit__hint">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
                <div>
                    <dt>{{ t('partners.view.overview.credit.term') }}</dt>
                    <dd data-testid="overview-credit-term">
                        <template v-if="credit.figures.value.termDays !== null">{{
                            t('partners.credit.days', { n: credit.figures.value.termDays })
                        }}</template>
                        <span v-else class="overview-credit__hint">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
            </dl>
            <MvStatusBadge
                v-if="
                    credit.figures.value.amount === null && credit.figures.value.termDays === null
                "
                variant="neutral"
                data-testid="overview-credit-prepayment"
                >{{ t('partners.view.overview.credit.prepayment') }}</MvStatusBadge
            >
        </template>
        <RouterLink :to="financeLink" class="overview-credit__link">{{
            t('partners.view.overview.credit.details')
        }}</RouterLink>
    </MvPanel>
</template>

<style scoped>
.overview-credit__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    margin: 0 0 12px;
}

.overview-credit__grid dt,
.overview-credit__hint {
    color: var(--app-text-grey);
    font-size: 13px;
}

.overview-credit__grid dd {
    margin: 4px 0 0;
    font-size: 18px;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.overview-credit__hint {
    font-weight: 400;
}

.overview-credit__link {
    display: block;
    margin-top: 12px;
    color: var(--el-color-primary);
    text-decoration: none;
}
</style>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRoute } from 'vue-router';
import {
    MvButton,
    MvErrorState,
    MvInDevelopment,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { contractFromQuery, prefillFromQuery } from '../../api/partnerCreditRules';
import { hasNoCreditFigures } from '../../api/partnerCreditView';
import { useCurrency } from '../../composables/useCurrency';
import { usePartnerCreditGapCount } from '../../composables/usePartnerCreditGapCount';
import { usePartnerCredit } from '../../composables/usePartnerCredit';
import { usePartnerCreditRequests } from '../../composables/usePartnerCreditRequests';
import { useAuthStore } from '../../stores/auth';
import { formatDecimal } from '../contracts/contractFormat';
import PartnerCreditChangeModal from './credit/PartnerCreditChangeModal.vue';
import PartnerCreditRequestsPanel from './credit/PartnerCreditRequestsPanel.vue';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const { currencyCode } = useCurrency();
const credit = usePartnerCredit(toRef(props, 'partnerId'));
const authStore = useAuthStore();
const requests = usePartnerCreditRequests(() => props.partnerId);
const canChange = computed(
    () =>
        authStore.hasPermission('EditPartners') &&
        authStore.hasPermission('ReadCounterpartyCredit'),
);
const gapCount = usePartnerCreditGapCount(
    () => props.partnerId,
    () => authStore.hasPermission('ReadCounterpartyCredit'),
);
// No router in component tests and stories.
const prefill = ref(prefillFromQuery(useRoute()?.query ?? {}));
const prefillContract = ref(contractFromQuery(useRoute()?.query ?? {}));
const modalOpen = ref(
    canChange.value && (prefill.value !== null || prefillContract.value !== null),
);
function closeModal(): void {
    modalOpen.value = false;
    prefill.value = null;
    prefillContract.value = null;
}
const hasOpen = computed(() => requests.items.value.some(r => r.status === 'submitted'));
const hint = computed(() =>
    !canChange.value
        ? t('partners.view.finance.changeHint')
        : hasOpen.value
          ? t('partners.credit.change.openHint')
          : '',
);
function sent(): void {
    closeModal();
    void requests.reload();
}
const marked = ['percent', 'basis'] as const;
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
                <MvButton
                    v-for="key in ['changeLimit', 'changeTerm', 'createApproval']"
                    :key="key"
                    variant="secondary"
                    native-type="button"
                    :disabled="!canChange || hasOpen"
                    :title="hint"
                    :data-testid="`partner-credit-${key}`"
                    @click="modalOpen = true"
                    >{{ t(`partners.view.finance.${key}`) }}</MvButton
                >
                <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
            </div>
            <MvNotice v-if="gapCount > 0" variant="warning" data-testid="partner-credit-gaps">
                {{ t('partners.credit.gaps', { n: gapCount }) }}
                <RouterLink to="/partners/defects?tab=credit-terms">{{
                    t('partners.credit.gapsOpen')
                }}</RouterLink>
            </MvNotice>
            <MvNotice variant="info">{{ t('partners.credit.hint') }}</MvNotice>
            <PartnerCreditChangeModal
                v-if="modalOpen"
                :partner-id="partnerId"
                :current="credit.figures.value"
                :currency="currencyCode"
                :prefill="prefill"
                :prefill-contract-id="prefillContract"
                @close="closeModal"
                @sent="sent"
            />
        </template>
    </MvPanel>
    <PartnerCreditRequestsPanel v-if="canChange || requests.items.value.length" :state="requests" />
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

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { fetchPartnerCredit, type PartnerCreditFigures } from '../../api/partners';
import { useCurrency } from '../../composables/useCurrency';
import { formatDecimal } from '../contracts/contractFormat';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const { currencyCode } = useCurrency();
const figures = ref<PartnerCreditFigures | null>(null);
const loading = ref(true);
const failed = ref(false);

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        figures.value = await fetchPartnerCredit(props.partnerId);
    } catch (e) {
        console.warn('[partners] could not load the partner credit:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
onMounted(load);
</script>

<template>
    <MvPanel data-testid="partner-credit">
        <h2 class="partner-credit__title">{{ t('partners.credit.title') }}</h2>
        <MvSkeleton v-if="loading" />
        <MvErrorState
            :retry-label="t('common.retry')"
            v-else-if="failed || !figures"
            :title="t('partners.credit.loadFailedTitle')"
            :message="t('partners.credit.loadFailedMessage')"
            @retry="load"
        />
        <template v-else>
            <dl class="partner-credit__grid">
                <div>
                    <dt>{{ t('partners.credit.limit') }}</dt>
                    <dd data-testid="partner-credit-limit">
                        <template v-if="figures.amount !== null">{{
                            formatDecimal(figures.amount, currencyCode)
                        }}</template>
                        <span v-else class="partner-credit__unset">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
                <div>
                    <dt>{{ t('partners.credit.term') }}</dt>
                    <dd data-testid="partner-credit-term">
                        <template v-if="figures.termDays !== null">{{
                            t('partners.credit.days', { n: figures.termDays })
                        }}</template>
                        <span v-else class="partner-credit__unset">{{
                            t('partners.credit.notSet')
                        }}</span>
                    </dd>
                </div>
            </dl>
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
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    margin: 0 0 12px;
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

@media (max-width: 800px) {
    .partner-credit__grid {
        grid-template-columns: 1fr;
    }
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { fetchPartnerTermsHistory } from '../../api/partnerTerms';
import type { DiscountRegistryItemFieldsFragment } from '../../api/generated/graphql';
import { formatDate } from '../../i18n/format';
import { partnerTermsHistoryLink } from '../../utils/partnerTermsLinks';
import { benefitText, benefitTypeLabel } from '../special-terms/benefit';

const props = defineProps<{ partnerId: string; partnerName: string }>();
const { t } = useI18n();
const open = ref(false);
const loading = ref(false);
const failed = ref(false);
const terms = ref<DiscountRegistryItemFieldsFragment[]>([]);
const total = ref(0);
const link = computed(() => partnerTermsHistoryLink(props.partnerId, props.partnerName));

async function toggle(): Promise<void> {
    open.value = !open.value;
    if (!open.value || loading.value) return;
    loading.value = true;
    failed.value = false;
    try {
        const result = await fetchPartnerTermsHistory(props.partnerId);
        terms.value = result.terms;
        total.value = result.total;
    } catch (e) {
        console.warn('[partners] could not load the terms history:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <section class="partner-terms-history" data-testid="partner-terms-history">
        <MvButton
            native-type="button"
            variant="secondary"
            size="sm"
            data-testid="partner-terms-history-toggle"
            @click="toggle"
            >{{
                open ? t('partners.terms.historyHide') : t('partners.terms.historyShow')
            }}</MvButton
        >
        <template v-if="open">
            <MvSkeleton v-if="loading" />
            <p
                v-else-if="failed"
                class="partner-terms-history__note"
                data-testid="terms-history-failed"
            >
                {{ t('partners.terms.historyFailed') }}
            </p>
            <p
                v-else-if="!terms.length"
                class="partner-terms-history__note"
                data-testid="terms-history-empty"
            >
                {{ t('partners.terms.historyEmpty') }}
            </p>
            <ul v-else class="partner-terms-history__items">
                <li v-for="item in terms" :key="item.id" class="partner-terms-history__row">
                    <RouterLink :to="`/commercial-terms/special-terms/${item.id}`">{{
                        item.title || `№ ${item.number}`
                    }}</RouterLink>
                    <span class="partner-terms-history__meta">
                        <MvStatusBadge
                            :variant="item.status === 'rejected' ? 'danger' : 'neutral'"
                            >{{ t(`partners.terms.historyStatus.${item.status}`) }}</MvStatusBadge
                        >
                        {{
                            item.benefitType === 'additional-discount'
                                ? t('partners.terms.benefit', { percent: item.percent })
                                : `${benefitTypeLabel(item.benefitType)} ${benefitText(item)}`
                        }}
                        · {{ t('partners.terms.until', { date: formatDate(item.validTo) }) }}
                    </span>
                </li>
            </ul>
            <RouterLink
                v-if="total > terms.length"
                :to="link"
                data-testid="partner-terms-history-more"
                >{{ t('partners.terms.showAll', { n: total }) }}</RouterLink
            >
        </template>
    </section>
</template>

<style scoped>
.partner-terms-history {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin-top: 16px;
    justify-items: start;
}

.partner-terms-history__note {
    margin: 0;
    color: var(--app-text-grey);
}

.partner-terms-history__items {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
    width: 100%;
}

.partner-terms-history__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    overflow-wrap: anywhere;
}

.partner-terms-history__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

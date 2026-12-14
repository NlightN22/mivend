<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvSkeleton, MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import { fetchCounterpartyParties, type PartnerRef } from '../../api/counterpartyParties';
import PartnerNameLink from '../../components/partners/PartnerNameLink.vue';
import {
    DISCOUNT_STATUS_BADGE_VARIANT,
    camelKey,
    fetchFacets,
    type DiscountStatus,
} from '../../api/discounts';
import { fetchMarketingActivity, type MarketingActivityDetail } from '../../api/marketing';
import MarketingStopAction from './MarketingStopAction.vue';
import { useCurrency } from '../../composables/useCurrency';
import { formatDate } from '../../i18n/format';
import MarketingPublishButton from './MarketingPublishButton.vue';
import { filledSections } from '../../utils/marketingCardSections';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import MarketingCardSection from '../../components/marketing/MarketingCardSection.vue';
import MarketingResultsSection from '../../components/marketing/MarketingResultsSection.vue';

const { t } = useI18n();
const labels = useMechanismTemplateLabels();
const { formatMinor } = useCurrency();
const route = useRoute();
const id = computed(() => String(route.params.id));
const activity = ref<MarketingActivityDetail | null>(null);
const audience = ref<Array<{ id: string; name: string; partner: PartnerRef | null }>>([]);
const groupName = ref('');
const loading = ref(true);
const failed = ref(false);
const filled = computed(() => (activity.value ? filledSections(activity.value) : null));

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        activity.value = await fetchMarketingActivity(id.value);
        const found = activity.value;
        if (!found) return;
        const ids = found.counterpartyIds ?? [];
        const [parties, facets] = await Promise.allSettled([
            fetchCounterpartyParties(ids),
            fetchFacets(),
        ]);
        audience.value = ids.map(i => {
            const party = parties.status === 'fulfilled' ? parties.value.get(i) : undefined;
            return { id: i, name: party?.name ?? i, partner: party?.partner ?? null };
        });
        const values = facets.status === 'fulfilled' ? facets.value.flatMap(f => f.values) : [];
        groupName.value =
            values.find(v => v.code === found.productGroup)?.name ?? found.productGroup ?? '';
    } catch (e) {
        console.warn('[marketing] could not load the activity:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}

watch(id, load);
onMounted(load);
</script>

<template>
    <CommercialTermsShell :title="t('marketing.page.title')">
        <MvErrorState
            v-if="failed"
            :retry-label="t('common.retry')"
            :title="t('marketing.card.loadFailedTitle')"
            :message="t('marketing.card.loadFailedMessage')"
            @retry="load"
        />
        <MvSkeleton v-else-if="loading && !activity" />
        <div v-else-if="!activity">
            <h1>{{ t('marketing.card.notFound') }}</h1>
            <RouterLink to="/commercial-terms/marketing">{{ t('marketing.card.back') }}</RouterLink>
        </div>
        <div v-else class="marketing-card">
            <div>
                <RouterLink class="marketing-card__back" to="/commercial-terms/marketing">{{
                    t('marketing.card.back')
                }}</RouterLink>
                <h2 class="marketing-card__title">{{ activity.title }}</h2>
                <div class="marketing-card__sub">
                    <span>{{
                        t('marketing.card.number', {
                            number: formatDocumentNumber(activity.number),
                        })
                    }}</span>
                    <MvStatusBadge
                        :variant="DISCOUNT_STATUS_BADGE_VARIANT[activity.status as DiscountStatus]"
                        >{{ t(`discounts.status.${camelKey(activity.status)}`) }}</MvStatusBadge
                    >
                </div>
            </div>

            <MarketingStopAction
                :activity="activity"
                @stopped="patch => Object.assign(activity!, patch)"
            />

            <MarketingCardSection
                :title="t('marketing.card.main')"
                :filled="filled!.main"
                data-section="main"
            >
                <dl class="marketing-card__facts">
                    <template v-if="activity.template">
                        <dt>{{ t('documentTemplates.label') }}</dt>
                        <dd data-testid="document-template-ref">
                            {{ labels.templateName(activity.template) }} (v{{
                                activity.template.version
                            }})
                        </dd>
                    </template>
                    <dt>{{ t('marketing.columns.kind') }}</dt>
                    <dd>{{ t(`marketing.kind.${activity.kind}`) }}</dd>
                    <dt>{{ t('marketing.columns.goal') }}</dt>
                    <dd>{{ activity.goal || '—' }}</dd>
                    <dt>{{ t('marketing.columns.period') }}</dt>
                    <dd>
                        {{ formatDate(String(activity.periodFrom)) }} —
                        {{ formatDate(String(activity.periodTo)) }}
                    </dd>
                    <dt>{{ t('marketing.columns.createdAt') }}</dt>
                    <dd>{{ formatDate(String(activity.createdAt)) }}</dd>
                </dl>
            </MarketingCardSection>

            <MarketingCardSection
                :title="t('marketing.card.participants')"
                :filled="filled!.participants"
                data-section="participants"
            >
                <p v-if="activity.scope === 'all'" class="marketing-card__note">
                    {{ t('marketing.scope.all') }}
                </p>
                <ul v-else class="marketing-card__customers">
                    <li v-for="customer in audience" :key="customer.id">
                        <PartnerNameLink :name="customer.name" :partner="customer.partner" />
                    </li>
                </ul>
            </MarketingCardSection>

            <MarketingCardSection
                :title="t('marketing.card.mechanic')"
                :filled="filled!.mechanics"
                data-section="mechanics"
            >
                <dl class="marketing-card__facts">
                    <dt>{{ t('marketing.columns.percent') }}</dt>
                    <dd>{{ activity.percent }}%</dd>
                    <dt>{{ t('marketing.columns.productGroup') }}</dt>
                    <dd>{{ groupName || '—' }}</dd>
                    <dt>{{ t('marketing.columns.priceType') }}</dt>
                    <dd>{{ activity.priceTypeCode }}</dd>
                    <dt>{{ t('marketing.card.compatibility') }}</dt>
                    <dd>{{ t('marketing.card.highestDiscountWins') }}</dd>
                    <dt>{{ t('marketing.card.justification') }}</dt>
                    <dd>{{ activity.justification || '—' }}</dd>
                </dl>
            </MarketingCardSection>

            <MarketingCardSection
                :title="t('marketing.card.economics')"
                :filled="filled!.economics"
                data-section="economics"
            >
                <dl class="marketing-card__facts">
                    <dt>{{ t('marketing.columns.budget') }}</dt>
                    <dd>
                        {{
                            activity.budget === null
                                ? t('marketing.card.noBudget')
                                : formatMinor(activity.budget)
                        }}
                    </dd>
                </dl>
            </MarketingCardSection>

            <MarketingCardSection
                :title="t('marketing.card.publication')"
                :filled="filled!.publication"
                data-section="publication"
            >
                <dl class="marketing-card__facts">
                    <dt>{{ t('marketing.card.published') }}</dt>
                    <dd>
                        {{
                            t(
                                activity.publishedToClient
                                    ? 'marketing.card.yes'
                                    : 'marketing.card.no',
                            )
                        }}
                    </dd>
                </dl>
                <MarketingPublishButton
                    v-model="activity.publishedToClient"
                    :activity-id="activity.id"
                    :status="activity.status"
                />
            </MarketingCardSection>

            <MarketingCardSection
                :title="t('marketing.card.approval')"
                :filled="filled!.approval"
                data-section="approval"
            >
                <p class="marketing-card__note">
                    {{
                        t('marketing.card.approvalHint', {
                            number: formatDocumentNumber(activity.grantRequestNumber),
                        })
                    }}
                </p>
                <RouterLink :to="`/commercial-terms/special-terms/${activity.registryEntryId}`">{{
                    t('marketing.card.openRegistryRow')
                }}</RouterLink>
            </MarketingCardSection>

            <MarketingResultsSection :activity-id="activity.id" />
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.marketing-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.marketing-card__back {
    color: var(--app-text-grey);
    font-size: 13px;
}

.marketing-card__title {
    margin: 6px 0;
    font-size: 28px;
    letter-spacing: -0.03em;
    overflow-wrap: anywhere;
}

.marketing-card__sub {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    color: var(--app-text-grey);
    font-size: 14px;
}

.marketing-card__facts {
    display: grid;
    grid-template-columns: minmax(140px, 220px) minmax(0, 1fr);
    gap: 10px 16px;
    margin: 0;
}

.marketing-card__facts dt {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.marketing-card__facts dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.marketing-card__note {
    margin: 0 0 8px;
}

.marketing-card__customers {
    margin: 0;
    padding-left: 18px;
}

@media (max-width: 800px) {
    .marketing-card__title {
        font-size: 22px;
    }

    .marketing-card__facts {
        grid-template-columns: minmax(0, 1fr);
        gap: 2px;
    }

    .marketing-card__facts dd {
        margin-bottom: 8px;
    }
}
</style>

<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import { computed, onMounted } from 'vue';
import { usePriceTypeNames } from '../../composables/usePriceTypeNames';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvSkeleton, MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import { DISCOUNT_STATUS_BADGE_VARIANT, camelKey, type DiscountStatus } from '../../api/discounts';
import { useMarketingActivityCard } from '../../composables/useMarketingActivityCard';
import MarketingStopAction from './MarketingStopAction.vue';
import { useAuthStore } from '../../stores/auth';
import { useCurrency } from '../../composables/useCurrency';
import { useLadderText } from '../../composables/useLadderText';
import { formatDate } from '../../i18n/format';
import MarketingPublishButton from './MarketingPublishButton.vue';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import MarketingRebateProgram from '../../components/marketing/MarketingRebateProgram.vue';
import MarketingExtraEntries from '../../components/marketing/MarketingExtraEntries.vue';
import MarketingQuantityMechanic from '../../components/marketing/MarketingQuantityMechanic.vue';
import FundingShareRows from '../../components/commercial-terms/FundingShareRows.vue';
import MarketingCardSection from '../../components/marketing/MarketingCardSection.vue';
import MarketingParticipantsSection from '../../components/marketing/MarketingParticipantsSection.vue';
import MarketingResultsSection from '../../components/marketing/MarketingResultsSection.vue';

const { t } = useI18n();
const { names: typeNames, load: loadTypeNames } = usePriceTypeNames();
onMounted(() => void loadTypeNames());
const labels = useMechanismTemplateLabels();
const { formatMinor } = useCurrency();
const ladderText = useLadderText();
const route = useRoute();
const id = computed(() => String(route.params.id));
const auth = useAuthStore();
const namesClients = computed(() => auth.hasPermission('ReadCounterparty'));
const { activity, audience, groupName, loading, failed, filled, load } = useMarketingActivityCard(
    id,
    namesClients,
);
</script>

<template>
    <CommercialTermsShell term="marketingActivity" :title="t('marketing.page.title')">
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

            <MarketingParticipantsSection
                :activity="activity"
                :audience="audience"
                :names-clients="namesClients"
                :filled="filled!.participants"
            />

            <MarketingCardSection
                :title="t('marketing.card.mechanic')"
                :filled="filled!.mechanics"
                data-section="mechanics"
            >
                <dl class="marketing-card__facts">
                    <MarketingQuantityMechanic
                        v-if="activity.gift || activity.bundle || activity.fixedPrice != null"
                        :activity="activity"
                    />
                    <template v-else-if="activity.ladder">
                        <dt>{{ t('marketing.ladder.scale') }}</dt>
                        <dd data-testid="marketing-ladder">{{ ladderText(activity.ladder) }}</dd>
                    </template>
                    <template v-else>
                        <dt>{{ t('marketing.columns.percent') }}</dt>
                        <dd>{{ activity.percent }}%</dd>
                    </template>
                    <MarketingExtraEntries :entries="activity.mechanicEntries" />
                    <MarketingRebateProgram :activity="activity" @changed="load" />
                    <template v-if="!activity.gift && !activity.bundle">
                        <dt>{{ t('marketing.columns.productGroup') }}</dt>
                        <dd>{{ groupName || '—' }}</dd>
                    </template>
                    <dt>{{ t('marketing.columns.priceType') }}</dt>
                    <dd>
                        {{ activity.priceTypeCodes.map(c => typeNames.get(c) ?? c).join(', ') }}
                    </dd>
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
                    <dt>{{ t('marketing.columns.targetSales') }}</dt>
                    <dd>
                        {{
                            activity.targetSales === null
                                ? t('marketing.card.noTarget')
                                : formatMinor(activity.targetSales)
                        }}
                    </dd>
                    <FundingShareRows
                        :own="activity.fundingOwnPercent"
                        :supplier="activity.fundingSupplierPercent"
                    />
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
                <a
                    v-if="activity.approvalUrl"
                    class="marketing-card__work-link"
                    :href="activity.approvalUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="marketing-open-in-work"
                    >{{ t('marketing.card.openInWork') }}</a
                >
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

.marketing-card__facts dt,
.marketing-card__facts :deep(dt) {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.marketing-card__facts dd,
.marketing-card__facts :deep(dd) {
    margin: 0;
    overflow-wrap: anywhere;
}

.marketing-card__note {
    margin: 0 0 8px;
}

.marketing-card__work-link {
    margin-inline-start: 16px;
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

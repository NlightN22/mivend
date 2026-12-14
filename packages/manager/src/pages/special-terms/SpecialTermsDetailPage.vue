<script setup lang="ts">
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
    formatDocumentNumber,
} from '@mivend/ui-kit';
import { fetchSpecialTerms, type SpecialTermsDetail } from '../../api/specialTerms';
import { useSpecialTermsPublish } from '../../composables/useSpecialTermsPublish';
import { toDiscountRows } from '../../components/discounts/discountsRows';
import { formatDate } from '../../i18n/format';

const { t } = useI18n();
const route = useRoute();
const detail = ref<SpecialTermsDetail | null>(null);
const loading = ref(true);
const failed = ref(false);

const publish = useSpecialTermsPublish(() => String(route.params.id));
const canToggle = computed(
    () =>
        publish.allowed.value &&
        !!detail.value &&
        (detail.value.entry.publishedToClient || detail.value.entry.status === 'materialized'),
);

async function togglePublished(): Promise<void> {
    if (!detail.value) return;
    const next = await publish.set(!detail.value.entry.publishedToClient);
    if (next !== null) detail.value.entry.publishedToClient = next;
}

const row = computed(() =>
    detail.value
        ? toDiscountRows(
              [detail.value.entry],
              new Map(detail.value.customers.map(c => [c.id, c.name])),
          )[0]
        : null,
);
const approvalKey = computed(() => {
    const status = detail.value?.entry.status;
    if (!status) return '';
    return status === 'materialized'
        ? 'approvalApproved'
        : `approval${status[0].toUpperCase()}${status.slice(1)}`;
});

const dateOrDash = (value: string | null): string => (value ? formatDate(value) : '—');

async function load(): Promise<void> {
    loading.value = true;
    failed.value = false;
    try {
        detail.value = await fetchSpecialTerms(String(route.params.id));
    } catch (e) {
        console.warn('[special-terms] could not load the card:', e);
        failed.value = true;
    } finally {
        loading.value = false;
    }
}
onMounted(load);
</script>

<template>
    <CommercialTermsShell :title="t('specialTerms.page.title')">
        <div class="special-terms-detail">
            <RouterLink class="special-terms-detail__back" to="/commercial-terms/special-terms">{{
                t('specialTerms.detail.back')
            }}</RouterLink>
            <MvSkeleton v-if="loading" />
            <MvErrorState
                v-else-if="failed"
                :title="t('specialTerms.detail.loadFailed')"
                :message="t('specialTerms.detail.retry')"
                :retry-label="t('specialTerms.detail.retry')"
                @retry="load"
            />
            <MvNotice
                v-else-if="!detail || !row"
                variant="info"
                data-testid="special-terms-not-found"
                >{{ t('specialTerms.detail.notFound') }}</MvNotice
            >
            <template v-else>
                <h2 class="special-terms-detail__title" data-testid="special-terms-title">
                    {{ detail.entry.title || formatDocumentNumber(detail.entry.number) }}
                </h2>
                <MvPanel>
                    <div
                        v-if="detail.entry.status === 'draft'"
                        class="special-terms-detail__actions"
                    >
                        <RouterLink
                            :to="`/commercial-terms/special-terms/${detail.entry.id}/edit`"
                            data-testid="special-terms-edit"
                            >{{ t('specialTerms.detail.editDraft') }}</RouterLink
                        >
                    </div>
                    <div v-if="canToggle" class="special-terms-detail__actions">
                        <MvButton
                            :variant="detail.entry.publishedToClient ? 'secondary' : 'primary'"
                            :disabled="publish.busy.value"
                            data-testid="special-terms-publish"
                            @click="togglePublished"
                            >{{
                                detail.entry.publishedToClient
                                    ? t('specialTerms.detail.unpublish')
                                    : t('specialTerms.detail.publish')
                            }}</MvButton
                        >
                        <MvNotice v-if="publish.error.value" variant="error">{{
                            publish.error.value
                        }}</MvNotice>
                    </div>
                    <dl class="special-terms-detail__facts">
                        <div>
                            <dt>{{ t('specialTerms.detail.number') }}</dt>
                            <dd>{{ formatDocumentNumber(detail.entry.number) }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.status') }}</dt>
                            <dd>
                                <MvStatusBadge :variant="row.statusVariant">{{
                                    row.statusLabel
                                }}</MvStatusBadge>
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.discount') }}</dt>
                            <dd>
                                {{
                                    detail.entry.percent === null ? '—' : `${detail.entry.percent}%`
                                }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.priceType') }}</dt>
                            <dd>{{ detail.entry.priceTypeCode ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.productGroup') }}</dt>
                            <dd>
                                {{
                                    detail.entry.facetValueCode ??
                                    t('specialTerms.detail.allProducts')
                                }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.period') }}</dt>
                            <dd>
                                {{ dateOrDash(detail.entry.validFrom) }} –
                                {{ dateOrDash(detail.entry.validTo) }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.customers') }}</dt>
                            <dd data-testid="special-terms-customers">
                                <template v-if="detail.customers.length">{{
                                    detail.customers.map(c => c.name).join(', ')
                                }}</template>
                                <template v-else>{{
                                    t('specialTerms.detail.allCustomers')
                                }}</template>
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.contract') }}</dt>
                            <dd>{{ detail.entry.contractNumber ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.commitment') }}</dt>
                            <dd data-testid="special-terms-commitment">
                                {{
                                    detail.entry.commitmentNumber
                                        ? formatDocumentNumber(detail.entry.commitmentNumber)
                                        : t('specialTerms.detail.noCommitment')
                                }}
                            </dd>
                        </div>
                        <div v-if="detail.entry.commitmentExceptionReason">
                            <dt>{{ t('specialTerms.detail.exceptionReason') }}</dt>
                            <dd>{{ detail.entry.commitmentExceptionReason }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.form.fields.commitmentMissAction') }}</dt>
                            <dd data-testid="special-terms-miss-action">
                                {{
                                    t(
                                        `specialTerms.missAction.${detail.entry.commitmentMissAction ?? 'unset'}`,
                                    )
                                }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.belowFloor') }}</dt>
                            <dd>
                                {{
                                    detail.entry.allowsBelowFloor
                                        ? t('specialTerms.detail.belowFloorAsked')
                                        : t('specialTerms.detail.belowFloorNo')
                                }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.approval') }}</dt>
                            <dd data-testid="special-terms-approval">
                                {{ t(`specialTerms.detail.${approvalKey}`) }}
                            </dd>
                        </div>
                        <div>
                            <dt>{{ t('specialTerms.detail.shownToCustomer') }}</dt>
                            <dd data-testid="special-terms-published">
                                {{
                                    detail.entry.publishedToClient
                                        ? t('specialTerms.detail.shown')
                                        : t('specialTerms.detail.notShown')
                                }}
                            </dd>
                        </div>
                        <div v-if="detail.entry.justification" class="special-terms-detail__wide">
                            <dt>{{ t('specialTerms.detail.justification') }}</dt>
                            <dd>{{ detail.entry.justification }}</dd>
                        </div>
                    </dl>
                </MvPanel>
            </template>
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.special-terms-detail {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.special-terms-detail__back {
    font-size: 13px;
}

.special-terms-detail__title {
    margin: 0;
    font-size: 26px;
    letter-spacing: -0.03em;
    overflow-wrap: anywhere;
}

.special-terms-detail__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: 14px;
}

.special-terms-detail__facts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
    gap: 14px 24px;
    margin: 0;
}

.special-terms-detail__facts dt {
    margin: 0 0 2px;
    font-size: 12px;
    color: var(--app-text-grey);
}

.special-terms-detail__facts dd {
    margin: 0;
    overflow-wrap: anywhere;
}

.special-terms-detail__wide {
    grid-column: 1 / -1;
}
</style>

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
    formatDocumentNumber,
} from '@mivend/ui-kit';
import {
    fetchSpecialTerms,
    stopSpecialTerms,
    type SpecialTermsDetail,
} from '../../api/specialTerms';
import StopGrantAction from '../../components/commercial-terms/StopGrantAction.vue';
import { useSpecialTermsPublish } from '../../composables/useSpecialTermsPublish';
import SpecialTermsFacts from '../../components/special-terms/SpecialTermsFacts.vue';
import SpecialTermsEconomics from '../../components/special-terms/SpecialTermsEconomics.vue';
import SpecialTermsPaperForm from '../../components/special-terms/SpecialTermsPaperForm.vue';
import SpecialTermsSignedPaper from '../../components/special-terms/SpecialTermsSignedPaper.vue';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const route = useRoute();
const detail = ref<SpecialTermsDetail | null>(null);
const loading = ref(true);
const failed = ref(false);

const auth = useAuthStore();
const publish = useSpecialTermsPublish(() => String(route.params.id));
const canToggle = computed(
    () =>
        publish.allowed.value &&
        !!detail.value &&
        detail.value.entry.benefitType !== 'markup' &&
        (detail.value.entry.publishedToClient || detail.value.entry.status === 'materialized'),
);

async function togglePublished(): Promise<void> {
    if (!detail.value) return;
    const next = await publish.set(!detail.value.entry.publishedToClient);
    if (next !== null) detail.value.entry.publishedToClient = next;
}

const canStop = computed(() => {
    const entry = detail.value?.entry;
    return (
        publish.allowed.value &&
        entry?.status === 'materialized' &&
        !!entry.discountRuleId &&
        !!entry.validTo &&
        new Date(entry.validTo).getTime() > Date.now()
    );
});

async function stop(reason: string): Promise<void> {
    const stopped = await stopSpecialTerms(String(route.params.id), reason);
    Object.assign(detail.value!.entry, stopped);
}

const economicsSubject = computed(() => {
    const entry = detail.value!.entry;
    return {
        counterpartyIds: entry.counterpartyIds ?? [],
        percent: entry.percent,
        validFrom: entry.validFrom,
        validTo: entry.validTo,
        facetCode: entry.facetCode,
        facetValueCode: entry.facetValueCode,
        contractCommitmentId: entry.contractCommitmentId,
    };
});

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
    <CommercialTermsShell term="specialTerms" :title="t('specialTerms.page.title')">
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
            <MvNotice v-else-if="!detail" variant="info" data-testid="special-terms-not-found">{{
                t('specialTerms.detail.notFound')
            }}</MvNotice>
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
                    <StopGrantAction
                        class="special-terms-detail__actions"
                        :stopped-at="detail.entry.stoppedAt"
                        :stopped-by-name="detail.entry.stoppedByName"
                        :stop-reason="detail.entry.stopReason"
                        :allowed="canStop"
                        :stop="stop"
                    />
                    <div v-if="detail.entry.approvalUrl" class="special-terms-detail__actions">
                        <a
                            :href="detail.entry.approvalUrl"
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="special-terms-open-in-work"
                            >{{ t('specialTerms.detail.openInWork') }}</a
                        >
                    </div>
                    <SpecialTermsFacts :detail="detail" />
                </MvPanel>
                <SpecialTermsPaperForm
                    v-if="detail.entry.status !== 'draft' && detail.entry.counterpartyIds?.length"
                    :entry-id="String(detail.entry.id)"
                    :terms-number="detail.entry.number"
                    :can-print="publish.allowed.value"
                    :can-open-templates="auth.hasPermission('ReadDocumentTemplate')"
                />
                <SpecialTermsSignedPaper
                    v-if="detail.entry.commitmentLevel === 'customer-signed'"
                    :entry-id="String(detail.entry.id)"
                    :can-upload="false"
                    filed
                />
                <MvPanel
                    v-if="['additional-discount', 'markup'].includes(detail.entry.benefitType)"
                >
                    <SpecialTermsEconomics
                        :markup="detail.entry.benefitType === 'markup'"
                        :subject="economicsSubject"
                        :company-wide="!detail.entry.counterpartyIds?.length"
                    />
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
</style>

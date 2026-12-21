<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvSkeleton } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    useRebateAgreementPage,
    resolveNewPartner,
} from '../../composables/useRebateAgreementPage';
import type { RebatePartnerRef } from '../../composables/useRebateAgreementPage';
import { useRebateCommitments } from '../../composables/useRebateCommitments';
import { rebateAgreementLink } from '../../utils/relatedDocuments';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateDocumentsPanel from '../../components/rebate-documents/RebateDocumentsPanel.vue';
import RebateAgreementRecipient from '../../components/commercial-terms/RebateAgreementRecipient.vue';
import RebateNewVersion from '../../components/commercial-terms/RebateNewVersion.vue';
import RebateAgreementForm from '../../components/commercial-terms/RebateAgreementForm.vue';
import RebateAgreementView from '../../components/commercial-terms/RebateAgreementView.vue';
import RebatePartnerPicker, {
    type PickedPartner,
} from '../../components/commercial-terms/RebatePartnerPicker.vue';
import RebateTransitionBar from '../../components/commercial-terms/RebateTransitionBar.vue';
import RelatedDocuments from '../../components/commercial-terms/RelatedDocuments.vue';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const uuid = computed(() => (typeof route.params.uuid === 'string' ? route.params.uuid : null));
const page = useRebateAgreementPage(uuid);
const agreement = computed(() => page.data.value.agreement);

const chosen = ref<RebatePartnerRef | null>(null);
watch(
    () => [route.query.partner, route.query.partnerId],
    async ([u, id]) => {
        if (uuid.value) return;
        chosen.value = await resolveNewPartner(
            typeof u === 'string' ? u : null,
            typeof id === 'string' ? id : null,
        );
    },
    { immediate: true },
);
const partner = computed<RebatePartnerRef | null>(() =>
    agreement.value
        ? {
              uuid: agreement.value.partnerUuid,
              id: agreement.value.partnerId,
              name: agreement.value.partnerName,
          }
        : chosen.value,
);
const pick = (p: PickedPartner | null): void => {
    chosen.value = p;
};
const commitments = useRebateCommitments(computed(() => partner.value?.id ?? null));
const commitment = computed(
    () =>
        commitments.options.value.find(
            o => o.uuid === agreement.value?.goalPartnerCommitmentUuid,
        ) ?? null,
);
const editable = computed(() => !uuid.value || agreement.value?.status === 'draft');
const canManage = computed(() => auth.hasPermission('ManageRebateAgreement'));
const title = computed(() =>
    agreement.value
        ? t('rebatePages.agreement.title', { number: agreement.value.number })
        : t('rebatePages.agreement.newTitle'),
);
// Saving or filing on the agreement's own page keeps the route, so it must reread.
const open = (id: string): void => {
    if (uuid.value === id) page.reload();
    else void router.replace(rebateAgreementLink(id));
};
</script>

<template>
    <CommercialTermsShell term="rebateAgreement" :title="title">
        <MvSkeleton v-if="page.loading.value && !agreement && uuid" />
        <MvErrorState
            v-else-if="page.failed.value"
            :retry-label="t('common.retry')"
            :title="t('partners.rebate.loadFailedTitle')"
            :message="t('partners.rebate.loadFailedMessage')"
            @retry="page.reload"
        />
        <MvNotice v-else-if="page.notFound.value" variant="warning">{{
            t('partners.rebate.errors.NOT_FOUND')
        }}</MvNotice>
        <template v-else>
            <RebatePartnerPicker
                v-if="!uuid"
                :model-value="
                    chosen
                        ? { id: chosen.id ?? '', uuid: chosen.uuid, name: chosen.name ?? '' }
                        : null
                "
                @update:model-value="pick"
            />
            <RelatedDocuments
                :documents="{
                    partner: partner ? { id: partner.id, name: partner.name } : null,
                    commitment: commitment
                        ? {
                              number: commitment.number,
                              partnerId: commitment.partnerId,
                              id: commitment.id,
                          }
                        : null,
                    settlements: page.data.value.settlements,
                    erp: null,
                }"
            />
            <p v-if="agreement?.supersedesUuid" data-testid="rebate-supersedes">
                <RouterLink :to="rebateAgreementLink(agreement.supersedesUuid)">{{
                    t('rebatePages.version.replaces')
                }}</RouterLink>
            </p>
            <RebateAgreementRecipient
                v-if="agreement"
                :agreement="agreement"
                :can-manage="canManage"
                @changed="page.reload"
            />
            <template v-if="partner && editable && canManage">
                <RebateAgreementForm
                    :key="`${agreement?.uuid ?? 'new'}-${partner.uuid}`"
                    :partner-uuid="partner.uuid"
                    :commitments="commitments.options.value"
                    :commitments-loading="commitments.loading.value"
                    :commitments-failed="commitments.failed.value"
                    :templates="page.data.value.templates"
                    :editing="agreement"
                    @saved="open"
                    @sent="open"
                />
            </template>
            <template v-else-if="agreement">
                <RebateTransitionBar
                    v-if="canManage"
                    :uuid="agreement.uuid"
                    :status="agreement.status"
                    :partner-uuid="agreement.partnerUuid"
                    :published-to-client="agreement.publishedToClient"
                    with-publish
                    @changed="page.reload"
                />
                <RebateNewVersion
                    v-if="['active', 'suspended'].includes(agreement.status)"
                    :key="`version-${agreement.uuid}`"
                    :uuid="agreement.uuid"
                    :can-manage="canManage"
                    @created="open"
                />
                <RebateAgreementView
                    :agreement="agreement"
                    :progress="page.data.value.progress"
                    :settlements="page.data.value.settlements"
                />
            </template>
            <RebateDocumentsPanel
                v-if="agreement"
                :key="`docs-${agreement.uuid}`"
                :uuid="agreement.uuid"
                :partner-id="agreement.partnerId"
                :status="agreement.status"
                @changed="page.reload"
            />
        </template>
    </CommercialTermsShell>
</template>

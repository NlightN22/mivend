<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useRebateProgramPage } from '../../composables/useRebateProgramPage';
import { canEditProgram, canJoinProgram, programErrorText } from '../../utils/rebateProgramView';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import RebateProgramApprovalNotice from '../../components/commercial-terms/RebateProgramApprovalNotice.vue';
import RebateProgramActions from '../../components/commercial-terms/RebateProgramActions.vue';
import RebateProgramPublication from '../../components/commercial-terms/RebateProgramPublication.vue';
import RebateProgramForm from '../../components/commercial-terms/RebateProgramForm.vue';
import RebateProgramAcceptances from '../../components/commercial-terms/RebateProgramAcceptances.vue';
import RebateProgramParticipants from '../../components/commercial-terms/RebateProgramParticipants.vue';
import RebateProgramSummary from '../../components/commercial-terms/RebateProgramSummary.vue';

const route = useRoute();
const router = useRouter();
const { t, te } = useI18n();
const authStore = useAuthStore();
const uuid = typeof route.params.uuid === 'string' ? route.params.uuid : null;
const seesPartners = computed(() => authStore.hasPermission('ReadPartners'));
const page = useRebateProgramPage(uuid, () => seesPartners.value);
const canManage = computed(() => authStore.hasPermission('ManageRebateProgram'));
const program = page.program;
const canRecordAcceptance = computed(() => authStore.hasPermission('RecordRebateAcceptance'));
const partnerNames = computed(() =>
    Object.fromEntries(
        page.participants.value.map(p => [
            p.partnerUuid,
            { id: p.partnerId ?? null, name: p.partnerName ?? p.partnerUuid },
        ]),
    ),
);
const title = computed(() =>
    program.value
        ? t('commercialTerms.programs.cardTitle', { number: program.value.number })
        : t('commercialTerms.programs.newTitle'),
);
const actionText = computed(() =>
    page.actionError.value ? programErrorText(t, te, page.actionError.value) : '',
);

function onSaved(savedUuid: string): void {
    if (savedUuid === uuid) void page.load();
    else void router.replace(`/commercial-terms/rebate-programs/${savedUuid}`);
}
</script>

<template>
    <CommercialTermsShell term="rebateProgram" :title="title">
        <p>
            <RouterLink to="/commercial-terms/rebate-programs">{{
                t('commercialTerms.programs.back')
            }}</RouterLink>
        </p>
        <MvErrorState
            v-if="page.failed.value"
            :retry-label="t('common.retry')"
            :title="t('commercialTerms.programs.loadFailedTitle')"
            :message="t('commercialTerms.programs.loadFailedMessage')"
            @retry="page.load"
        />
        <p v-else-if="page.loading.value">{{ t('commercialTerms.programs.loading') }}</p>
        <p v-else-if="!program">{{ t('commercialTerms.programs.errors.NOT_FOUND') }}</p>
        <template v-else>
            <RebateProgramApprovalNotice :status="program.status" :approval="program.approval" />
            <MvNotice v-if="actionText" variant="warning" data-testid="program-action-error">{{
                actionText
            }}</MvNotice>
            <template v-if="canEditProgram(program.status) && canManage">
                <p data-testid="program-scope">
                    {{ t('commercialTerms.programs.scope.title') }}:
                    {{
                        page.scopeVersion.value === null
                            ? t('commercialTerms.programs.scope.notSet')
                            : t('commercialTerms.programs.scope.set', {
                                  version: page.scopeVersion.value,
                              })
                    }}
                </p>
                <RebateProgramForm
                    :templates="page.templates.value"
                    :editing="program"
                    @saved="onSaved"
                />
            </template>
            <RebateProgramSummary
                v-else
                :program="program"
                :templates="page.templates.value"
                :scope-version="page.scopeVersion.value"
            />
            <RebateProgramPublication :program="program" :can-manage="canManage" />
            <RebateProgramActions v-if="canManage" :status="program.status" @move="page.transition">
                <template #terms>
                    <RebateProgramSummary
                        :program="program"
                        :templates="page.templates.value"
                        :scope-version="page.scopeVersion.value"
                    />
                </template>
            </RebateProgramActions>
            <RebateProgramParticipants
                v-if="program.status !== 'draft' && program.status !== 'approval'"
                :count="seesPartners ? null : program.participantCount"
                :participants="page.participants.value"
                :progress="page.progress.value"
                :outside="page.outside.value"
                :currency="program.currency"
                :goal-kind="program.goalKind"
                :period-from="program.periodFrom"
                :period-to="program.periodTo"
                :can-join="canJoinProgram(program.status)"
                :can-manage="canManage"
                :requires-acceptance="program.requiresAcceptance"
                :terms-version="program.termsVersion"
                :can-record-acceptance="canRecordAcceptance"
                @join="page.join"
                @exit="page.exit"
                @progress="page.loadProgress"
                @accept="page.acceptOnBehalf"
            />
            <RebateProgramAcceptances
                v-if="program.requiresAcceptance && seesPartners"
                :acceptances="page.acceptances.value"
                :partners="partnerNames"
                :current-version="program.termsVersion"
            />
        </template>
    </CommercialTermsShell>
</template>

<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvButton,
    MvErrorState,
    MvStatusBadge,
    MvFormField,
    MvInput,
    MvPanel,
    MvSkeleton,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { BADGE_VARIANT, sliceSetBadge } from '../../utils/sliceSetState';
import { useSliceSetCard } from '../../composables/useSliceSetCard';
import SliceMemberAddPanel from '../../components/sales-kpis/SliceMemberAddPanel.vue';
import SliceMembersPanel from '../../components/sales-kpis/SliceMembersPanel.vue';
import SliceRulesPanel from '../../components/sales-kpis/SliceRulesPanel.vue';
import type { MemberDimension } from '../../api/salesSlices';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const code = computed(() => String(route.params.code));
const card = useSliceSetCard(() => code.value);
const canManage = computed(() => auth.hasPermission('ManageSalesPlanKpis'));

const badge = computed(() => (card.set.value ? sliceSetBadge(card.set.value) : 'draft'));
const mayRequest = computed(
    () => canManage.value && badge.value !== 'approved' && badge.value !== 'pending',
);
const renaming = ref(false);
const draft = ref('');
const nameError = computed(() => renaming.value && draft.value.trim() === '');
function startRename(): void {
    draft.value = card.set.value?.name ?? '';
    renaming.value = true;
}
async function saveRename(): Promise<void> {
    if (draft.value.trim() === '') return;
    if (await card.rename(draft.value.trim())) renaming.value = false;
}
</script>

<template>
    <div v-if="!canManage">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-else-if="card.failed.value"
        :title="t('salesKpis.sets.card.loadFailedTitle')"
        :message="t('salesKpis.sets.card.loadFailedMessage')"
        @retry="card.reloadSet"
    />
    <MvSkeleton v-else-if="card.loading.value && !card.set.value" />
    <div v-else-if="card.notFound.value" class="slice-set-page__missing">
        <h1>{{ t('salesKpis.sets.card.notFound') }}</h1>
        <RouterLink to="/planning/slice-sets">{{ t('salesKpis.sets.card.back') }}</RouterLink>
    </div>
    <div v-else-if="card.set.value" class="slice-set-page">
        <header>
            <div class="slice-set-page__crumb">
                <RouterLink to="/planning/slice-sets">{{
                    t('salesKpis.sets.breadcrumb')
                }}</RouterLink>
                / {{ card.set.value.code }}
            </div>
            <div class="slice-set-page__title-row">
                <h1 class="slice-set-page__title">
                    {{ card.set.value.name }}
                    <GlossaryHint term="sliceSet" />
                </h1>
                <MvStatusBadge :variant="BADGE_VARIANT[badge]">{{
                    t(`salesKpis.sets.state.${badge}`)
                }}</MvStatusBadge>
                <MvButton v-if="mayRequest" @click="card.requestApproval">{{
                    t('salesKpis.sets.card.requestApproval')
                }}</MvButton>
                <MvButton v-if="canManage && !renaming" variant="secondary" @click="startRename">{{
                    t('salesKpis.sets.card.rename')
                }}</MvButton>
            </div>
            <p class="slice-set-page__meta">
                {{ t(`salesKpis.dimension.${card.set.value.dimension}`) }} ·
                {{
                    card.set.value.dimension === 'product'
                        ? t('salesKpis.rules.activeNow', { count: card.set.value.activeRuleCount })
                        : t('salesKpis.sets.card.activeMembers', {
                              count: card.set.value.activeMemberCount,
                          })
                }}
            </p>
            <p
                v-if="card.set.value.approval?.comment && badge !== 'approved'"
                class="slice-set-page__meta"
            >
                {{
                    t('salesKpis.sets.card.lastComment', {
                        comment: card.set.value.approval.comment,
                    })
                }}
            </p>
            <p v-if="card.actionFailed.value" class="slice-set-page__meta">
                {{ t('salesKpis.sets.card.actionFailed') }}
            </p>
        </header>

        <MvPanel v-if="renaming" :title="t('salesKpis.sets.card.rename')">
            <form class="slice-set-page__rename" novalidate @submit.prevent="saveRename">
                <MvFormField
                    :label="t('salesKpis.sets.form.name')"
                    required
                    :error="nameError ? t('salesKpis.sets.form.errors.nameRequired') : undefined"
                >
                    <MvInput v-model="draft" :error="nameError" />
                </MvFormField>
                <div class="slice-set-page__rename-actions">
                    <MvButton variant="secondary" native-type="button" @click="renaming = false">{{
                        t('common.cancel')
                    }}</MvButton>
                    <MvButton native-type="submit">{{ t('common.save') }}</MvButton>
                </div>
            </form>
        </MvPanel>

        <SliceRulesPanel
            v-if="card.set.value.dimension === 'product'"
            :key="card.set.value.id"
            :set-id="card.set.value.id"
            :editable="canManage"
            @saved="card.reloadSet"
        />
        <MvPanel v-else :title="t('salesKpis.members.title')">
            <SliceMembersPanel :card="card" :editable="canManage" />
        </MvPanel>

        <SliceMemberAddPanel
            v-if="canManage && card.set.value.dimension !== 'product'"
            :set-id="card.set.value.id"
            :dimension="card.set.value.dimension as MemberDimension"
            @added="
                card.reloadMembers();
                card.reloadSet();
            "
        />
    </div>
</template>

<style scoped>
.slice-set-page {
    display: flex;
    flex-direction: column;
    gap: 18px;
}
.slice-set-page__crumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}
.slice-set-page__crumb a {
    color: inherit;
    text-decoration: none;
}
.slice-set-page__title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
}
.slice-set-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}
.slice-set-page__meta {
    margin: 8px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
}
.slice-set-page__rename {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 480px;
}
.slice-set-page__rename-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
@media (max-width: 800px) {
    .slice-set-page__title {
        font-size: 22px;
    }
}
</style>

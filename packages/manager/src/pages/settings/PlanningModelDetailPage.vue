<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvButton,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSelect,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { usePlanningModelCard } from '../../composables/usePlanningModelCard';
import {
    POLICIES,
    granularityLabel,
    kindLabel,
    policyLabel,
} from '../../utils/planningModelLabels';
import PlanningModelDimensionList from '../../components/planning-models/PlanningModelDimensionList.vue';
import PlanningModelInlineName from '../../components/planning-models/PlanningModelInlineName.vue';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();
const card = usePlanningModelCard(() => String(route.params.id));
const canRead = computed(() => auth.hasPermission('ReadSalesPlans'));
const mayChange = computed(
    () => auth.hasPermission('ManageSalesPlanKpis') && card.model.value?.system === false,
);
const policyOptions = computed(() => POLICIES.map(value => ({ value, label: policyLabel(value) })));
</script>

<template>
    <div v-if="!canRead">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <MvErrorState
        v-else-if="card.failed.value"
        :retry-label="t('common.retry')"
        :title="t('planningModels.card.loadFailedTitle')"
        :message="t('planningModels.loadFailedMessage')"
        @retry="card.reload"
    />
    <MvSkeleton v-else-if="card.loading.value && !card.model.value" />
    <div v-else-if="card.notFound.value" class="planning-model-page__missing">
        <h1>{{ t('planningModels.card.notFound') }}</h1>
        <RouterLink to="/planning/models">{{ t('planningModels.card.back') }}</RouterLink>
    </div>
    <div v-else-if="card.model.value" class="planning-model-page">
        <header>
            <div class="planning-model-page__crumb">
                <RouterLink to="/planning/models">{{ t('planningModels.breadcrumb') }}</RouterLink>
                / {{ card.model.value.code }}
            </div>
            <div class="planning-model-page__title-row">
                <PlanningModelInlineName :card="card" :can-edit="mayChange" />
                <GlossaryHint term="planningModel" />
                <MvStatusBadge :variant="card.model.value.active ? 'success' : 'neutral'">{{
                    t(`planningModels.status.${card.model.value.active ? 'active' : 'inactive'}`)
                }}</MvStatusBadge>
                <MvStatusBadge v-if="card.model.value.system" variant="info">{{
                    t('planningModels.system')
                }}</MvStatusBadge>
                <MvButton v-if="mayChange" variant="secondary" @click="card.toggleActive">{{
                    t(`planningModels.${card.model.value.active ? 'deactivate' : 'activate'}`)
                }}</MvButton>
                <MvButton
                    v-if="mayChange && !card.model.value.system"
                    variant="secondary"
                    @click="card.toggleReserve"
                    >{{
                        t(
                            card.model.value.reserveAllowed
                                ? 'planningModels.reserve.forbid'
                                : 'planningModels.reserve.allow',
                        )
                    }}</MvButton
                >
            </div>
            <p class="planning-model-page__meta">
                {{ kindLabel(card.model.value.kindCode, card.model.value.kindCode) }} ·
                {{ granularityLabel(card.model.value.granularity) }}
            </p>
            <MvNotice v-if="card.model.value.reserveAllowed" variant="info">{{
                t('planningModels.reserve.note')
            }}</MvNotice>
            <MvNotice v-if="card.model.value.system" variant="info">{{
                t('planningModels.card.systemNote')
            }}</MvNotice>
            <MvNotice v-if="card.actionFailed.value" variant="warning">{{
                t('planningModels.actionFailed')
            }}</MvNotice>
        </header>
        <MvPanel :title="t('planningModels.card.policy')">
            <p class="planning-model-page__hint">{{ t('planningModels.card.policyHint') }}</p>
            <MvSelect
                v-if="mayChange"
                :model-value="card.model.value.compositionPolicy"
                :options="policyOptions"
                @update:model-value="card.setPolicy(String($event))"
            />
            <strong v-else>{{ policyLabel(card.model.value.compositionPolicy) }}</strong>
            <p class="planning-model-page__hint">
                {{ t(`planningModels.policyHelp.${card.model.value.compositionPolicy}`) }}
            </p>
        </MvPanel>
        <MvPanel :title="t('planningModels.card.dimensions')">
            <p class="planning-model-page__hint">{{ t('planningModels.card.dimensionsHint') }}</p>
            <PlanningModelDimensionList :dimensions="card.model.value.dimensions" />
        </MvPanel>
    </div>
</template>

<style scoped>
.planning-model-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
.planning-model-page__crumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}
.planning-model-page__crumb a {
    color: inherit;
    text-decoration: none;
}
.planning-model-page__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}
.planning-model-page__meta,
.planning-model-page__hint {
    margin: 6px 0;
    color: var(--app-text-body2);
    font-size: 14px;
}
</style>

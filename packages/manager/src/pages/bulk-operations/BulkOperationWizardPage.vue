<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvWizard } from '@mivend/ui-kit';
import BulkReviewStep from '../../components/bulk-operations/BulkReviewStep.vue';
import BulkRunStep from '../../components/bulk-operations/BulkRunStep.vue';
import { fetchBulkCatalog } from '../../api/bulkOperations';
import { operationUi } from '../../components/bulk-operations/operationUi';
import { useBulkWizard } from '../../composables/useBulkWizard';

// One shell for every operation: the operation brings only its select and parameters steps.
const { t } = useI18n();
const type = String(useRoute().params.operation);
const ui = operationUi(type);
const wizard = ui ? useBulkWizard(type, ui) : null;
const batch = computed(() => wizard?.flow.batch.value ?? null);
const running = computed(() => wizard?.step.value === 'run');

const catalogTitle = ref('');
const title = computed(() => catalogTitle.value || t('bulkOperations.defaultOperationTitle'));
onMounted(() => {
    void wizard?.init();
    void fetchBulkCatalog()
        .then(list => {
            const info = list.find(o => o.type === type);
            catalogTitle.value = info?.title ?? catalogTitle.value;
            if (wizard && info) wizard.maxRecords.value = info.maxRecords;
        })
        .catch(() => undefined);
});
</script>

<template>
    <div class="bulk-wizard-page">
        <div>
            <RouterLink class="bulk-wizard-page__back" to="/bulk-operations">{{
                t('bulkOperations.title')
            }}</RouterLink>
            <h1 class="bulk-wizard-page__title">
                {{ title }}
                <GlossaryHint term="bulkOperations" />
            </h1>
        </div>

        <MvNotice v-if="!ui || !wizard" variant="warning">
            {{ t('bulkOperations.unavailable') }}
        </MvNotice>
        <BulkRunStep
            v-else-if="running && batch"
            :batch="batch"
            :busy="wizard.flow.busy.value"
            :error="wizard.flow.error.value"
            @undo="wizard.undo"
        />
        <MvWizard
            v-else
            :steps="wizard.steps.value"
            :model-value="wizard.step.value"
            :next-disabled-reason="wizard.nextDisabledReason.value"
            :next-label="wizard.nextLabel.value"
            :busy="wizard.flow.busy.value"
            @update:model-value="wizard.goTo"
        >
            <MvNotice v-if="wizard.flow.error.value" variant="error">
                {{ wizard.flow.error.value }}
            </MvNotice>
            <component
                :is="ui.selectStep"
                v-show="wizard.step.value === 'select'"
                :selection="wizard.selection.value"
                :max-records="wizard.maxRecords.value"
                @update:selection="wizard.selection.value = $event"
            />
            <component
                :is="ui.parametersStep"
                v-if="wizard.step.value === 'parameters'"
                v-model="wizard.parameters.value"
            />
            <BulkReviewStep
                v-if="wizard.step.value === 'review' && batch"
                :batch="batch"
                @counted="wizard.willChange.value = $event"
            />
        </MvWizard>
    </div>
</template>

<style scoped>
.bulk-wizard-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
}

.bulk-wizard-page__back {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    text-decoration: none;
}

.bulk-wizard-page__title {
    margin: 6px 0 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .bulk-wizard-page__title {
        font-size: 22px;
    }
}
</style>

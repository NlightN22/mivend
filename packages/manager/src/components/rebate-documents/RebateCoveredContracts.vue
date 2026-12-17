<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { COVERED_CONTRACTS_CAP } from '../../api/rebateDocuments';
import { useRebateCoveredContracts } from '../../composables/useRebateCoveredContracts';
import CoveredContractPicker from './CoveredContractPicker.vue';

const props = defineProps<{
    uuid: string;
    partnerId: string | null;
    canEdit: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const c = useRebateCoveredContracts(toRef(props, 'uuid'), toRef(props, 'partnerId'), () =>
    emit('saved'),
);
</script>

<template>
    <MvPanel :title="t('rebateDocuments.covered.title')" data-testid="rebate-covered-contracts">
        <p class="covered__hint">{{ t('rebateDocuments.covered.hint') }}</p>
        <MvSkeleton v-if="c.loading.value && !c.covered.value.length" />
        <MvErrorState
            v-else-if="c.failed.value"
            :retry-label="t('common.retry')"
            :title="t('rebateDocuments.covered.loadFailed')"
            :message="t('rebateDocuments.covered.loadFailed')"
            @retry="c.reload"
        />
        <template v-else-if="!c.editing.value">
            <MvNotice v-if="c.isDefault.value" variant="info">{{
                t('rebateDocuments.covered.defaultNote')
            }}</MvNotice>
            <p v-if="!c.covered.value.length" class="covered__hint">
                {{ t('rebateDocuments.covered.empty') }}
            </p>
            <ul v-else class="covered__list">
                <li v-for="row in c.covered.value" :key="row.contractId">
                    {{ t('rebateDocuments.covered.contract', { number: row.number })
                    }}<template v-if="row.name"> · {{ row.name }}</template>
                </li>
            </ul>
            <MvButton
                v-if="canEdit"
                variant="secondary"
                native-type="button"
                data-testid="covered-edit"
                @click="c.startEdit"
                >{{ t('rebateDocuments.covered.edit') }}</MvButton
            >
            <p v-else class="covered__hint">{{ t('rebateDocuments.covered.draftOnly') }}</p>
        </template>
        <template v-else>
            <MvNotice v-if="c.candidatesFailed.value" variant="warning">{{
                t('rebateDocuments.covered.candidatesFailed')
            }}</MvNotice>
            <p v-else-if="!c.candidates.value.length" class="covered__hint">
                {{ t('rebateDocuments.covered.empty') }}
            </p>
            <CoveredContractPicker
                v-else
                v-model="c.selected.value"
                :candidates="c.candidates.value"
            />
            <MvNotice v-if="c.overCap.value" variant="warning">{{
                t('rebateDocuments.covered.overCap', { cap: COVERED_CONTRACTS_CAP })
            }}</MvNotice>
            <MvNotice v-if="c.error.value" variant="error">{{ c.error.value }}</MvNotice>
            <div class="covered__actions">
                <MvButton variant="secondary" native-type="button" @click="c.cancel">{{
                    t('rebateDocuments.covered.cancel')
                }}</MvButton>
                <MvButton
                    native-type="button"
                    :loading="c.saving.value"
                    :disabled="c.overCap.value"
                    data-testid="covered-save"
                    @click="c.save"
                    >{{ t('rebateDocuments.covered.save') }}</MvButton
                >
            </div>
        </template>
    </MvPanel>
</template>

<style scoped>
.covered__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.covered__list {
    margin: 8px 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
}

.covered__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
}
</style>

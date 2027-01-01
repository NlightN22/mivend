<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import {
    MvButton,
    MvDateTimeCell,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSelect,
    MvSkeleton,
    formatDocumentNumber,
} from '@mivend/ui-kit';
import { CONTRACT_FORM_KINDS, type ContractFormKind } from '../../api/contractDocuments';
import type { ContractAmendmentView } from '../../api/contracts';
import { useContractDocuments } from '../../composables/useContractDocuments';
import { permissionReason } from '../../utils/permissionReason';
import { formatDay } from './contractFormat';
import PrintedBodyNote from '../print-templates/PrintedBodyNote.vue';

const props = defineProps<{
    contractId: string;
    amendments: ContractAmendmentView[];
    canPrint: boolean;
    canOpenTemplates: boolean;
}>();
const { t, te } = useI18n();
const docs = useContractDocuments(toRef(props, 'contractId'));
const amendmentId = ref('');
const noRight = computed(() => permissionReason({ t, te }, ['ManageContracts']));
const options = computed(() =>
    props.amendments.map(a => ({
        value: a.id,
        label: t('contracts.forms.amendmentLabel', {
            number: formatDocumentNumber(a.number),
            date: formatDay(a.effectiveFrom),
        }),
    })),
);
const kindLabel = (kind: string): string =>
    te(`contracts.forms.kinds.${kind}`) ? t(`contracts.forms.kinds.${kind}`) : kind;
const disabled = (kind: ContractFormKind): boolean =>
    !props.canPrint ||
    !!docs.printing.value ||
    (kind === 'contract-supplementary-agreement' && !amendmentId.value);
const run = (kind: ContractFormKind): Promise<void> =>
    docs.print(kind, kind === 'contract-supplementary-agreement' ? amendmentId.value : null);
</script>

<template>
    <MvPanel :title="t('contracts.forms.title')" data-testid="contract-forms">
        <p class="forms__hint">{{ t('contracts.forms.hint') }}</p>
        <p v-if="!canPrint" class="forms__hint" data-testid="contract-forms-no-right">
            {{ noRight }}
        </p>
        <label class="forms__amendment">
            <span class="forms__hint">{{ t('contracts.forms.amendment') }}</span>
            <MvSelect
                v-model="amendmentId"
                :options="options"
                :placeholder="t('contracts.forms.chooseAmendment')"
                data-testid="contract-forms-amendment"
            />
        </label>
        <div class="forms__actions">
            <span
                v-for="kind in CONTRACT_FORM_KINDS"
                :key="kind"
                :title="canPrint ? undefined : noRight"
            >
                <MvButton
                    variant="secondary"
                    native-type="button"
                    :loading="docs.printing.value === kind"
                    :disabled="disabled(kind)"
                    :data-testid="`print-${kind}`"
                    @click="run(kind)"
                    >{{ t('contracts.forms.print') }}: {{ kindLabel(kind) }}</MvButton
                >
            </span>
        </div>
        <MvNotice v-if="docs.error.value" variant="error">
            {{ docs.error.value }}
            <RouterLink
                v-if="docs.needsTemplate.value && canOpenTemplates"
                to="/commercial-terms/print-templates"
                >{{ t('contracts.forms.openTemplates') }}</RouterLink
            >
        </MvNotice>
        <MvSkeleton v-if="docs.loading.value && !docs.documents.value.length" />
        <MvErrorState
            v-else-if="docs.failed.value"
            :retry-label="t('common.retry')"
            :title="t('contracts.forms.loadFailed')"
            :message="t('contracts.forms.loadFailed')"
            @retry="docs.reload"
        />
        <p v-else-if="!docs.documents.value.length" class="forms__hint">
            {{ t('contracts.forms.empty') }}
        </p>
        <ul v-else class="forms__list">
            <li v-for="doc in docs.documents.value" :key="doc.uuid" class="forms__item">
                <strong>
                    {{ kindLabel(doc.templateKind) }} {{ formatDocumentNumber(doc.number) }}
                </strong>
                <span class="forms__hint">
                    {{ t('contracts.forms.issued', { name: doc.issuedByName, at: '' }) }}
                    <MvDateTimeCell :value="doc.issuedAt as string" />
                </span>
                <PrintedBodyNote :source="doc.bodySource" />
                <a :href="doc.downloadUrl">{{ t('contracts.forms.download') }}</a>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.forms__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.forms__amendment {
    display: grid;
    gap: 4px;
    max-width: 420px;
    margin-bottom: 8px;
}

.forms__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
}

.forms__list {
    display: grid;
    gap: 10px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}

.forms__item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>

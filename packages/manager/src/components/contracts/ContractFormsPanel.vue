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
    counterpartyId: string;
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
const hasAmendments = computed(() => props.amendments.length > 0);
const disabled = (kind: ContractFormKind): boolean =>
    !props.canPrint ||
    !!docs.printing.value ||
    (kind === 'contract-supplementary-agreement' && !amendmentId.value);
const disabledReason = (kind: ContractFormKind): string | undefined => {
    if (!props.canPrint) return noRight.value;
    return kind === 'contract-supplementary-agreement' && !hasAmendments.value
        ? t('contracts.forms.noAmendmentsReason')
        : undefined;
};
const placeholderLabel = (code: string): string =>
    te(`printTemplates.placeholders.names.${code}`)
        ? t(`printTemplates.placeholders.names.${code}`)
        : code;
// Where a missing value is filled: the party cards hold their own, everything else is on the contract.
const whereTo = (code: string): { label: string; to: string | null } => {
    if (code.startsWith('organization'))
        return { label: t('contracts.forms.whereOrganization'), to: '/settings/organizations' };
    if (code.startsWith('counterparty'))
        return {
            label: t('contracts.forms.whereCounterparty'),
            to: `/customers/${props.counterpartyId}`,
        };
    return { label: t('contracts.forms.whereContract'), to: null };
};
const run = (kind: ContractFormKind): Promise<void> =>
    docs.print(kind, kind === 'contract-supplementary-agreement' ? amendmentId.value : null);
</script>

<template>
    <MvPanel id="contract-forms" :title="t('contracts.forms.title')" data-testid="contract-forms">
        <p class="forms__hint">{{ t('contracts.forms.hint') }}</p>
        <p v-if="!canPrint" class="forms__hint" data-testid="contract-forms-no-right">
            {{ noRight }}
        </p>
        <p v-if="!hasAmendments" class="forms__hint" data-testid="contract-forms-no-amendments">
            {{ t('contracts.forms.noAmendments') }}
        </p>
        <label v-else class="forms__amendment">
            <span class="forms__hint">{{ t('contracts.forms.amendment') }}</span>
            <MvSelect
                v-model="amendmentId"
                :options="options"
                :placeholder="t('contracts.forms.chooseAmendment')"
                data-testid="contract-forms-amendment"
            />
        </label>
        <div class="forms__actions">
            <span v-for="kind in CONTRACT_FORM_KINDS" :key="kind" :title="disabledReason(kind)">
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
        <MvNotice
            v-if="docs.missing.value.length"
            variant="error"
            data-testid="contract-forms-missing"
        >
            {{ t('contracts.forms.missingTitle') }}
            <ul class="forms__missing">
                <li v-for="code in docs.missing.value" :key="code">
                    {{ placeholderLabel(code) }}:
                    <RouterLink v-if="whereTo(code).to" :to="whereTo(code).to!">{{
                        whereTo(code).label
                    }}</RouterLink>
                    <template v-else>{{ whereTo(code).label }}</template>
                </li>
            </ul>
        </MvNotice>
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

.forms__missing {
    margin: 6px 0 0;
    padding-inline-start: 20px;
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

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import {
    MvButton,
    MvDateTimeCell,
    formatDocumentNumber,
    MvErrorState,
    MvInput,
    MvNotice,
    MvPanel,
    MvSkeleton,
} from '@mivend/ui-kit';
import { useRebateSupplementPrint } from '../../composables/useRebateSupplementPrint';
import { currentMonth, formatMonth, isMonth } from '../../utils/salesMonths';
import PrintedBodyNote from '../print-templates/PrintedBodyNote.vue';

const props = defineProps<{
    uuid: string;
    status: string;
    canPrint: boolean;
    canOpenTemplates: boolean;
}>();
const { t } = useI18n();
const p = useRebateSupplementPrint(toRef(props, 'uuid'));
const month = ref('');
const reportable = computed(() => ['active', 'suspended', 'ended'].includes(props.status));
const monthReady = computed(() => isMonth(month.value) && month.value < currentMonth());
const KINDS: Record<string, string> = {
    'rebate-agreement-supplement': 'supplement',
    'rebate-agreement-annex': 'annex',
    'rebate-accrual-report': 'report',
};
</script>

<template>
    <MvPanel :title="t('rebateDocuments.print.title')" data-testid="rebate-supplement-print">
        <p class="print__hint">{{ t('rebateDocuments.print.hint') }}</p>
        <div v-if="canPrint" class="print__actions">
            <MvButton
                native-type="button"
                :loading="p.printing.value === 'supplement'"
                :disabled="!!p.printing.value"
                data-testid="print-supplement"
                @click="p.print"
                >{{ t('rebateDocuments.print.action') }}</MvButton
            >
            <MvButton
                native-type="button"
                variant="secondary"
                :loading="p.printing.value === 'annex'"
                :disabled="!!p.printing.value"
                data-testid="print-annex"
                @click="p.printAnnex"
                >{{ t('rebateDocuments.print.annexAction') }}</MvButton
            >
        </div>
        <div v-if="canPrint && reportable" class="print__actions">
            <label class="print__month">
                <span class="print__meta">{{ t('rebateDocuments.print.month') }}</span>
                <MvInput v-model="month" type="month" data-testid="report-month" />
                <span class="print__meta" data-testid="report-month-help">{{
                    t('rebateDocuments.print.monthHelp')
                }}</span>
            </label>
            <MvButton
                native-type="button"
                variant="secondary"
                :loading="p.printing.value === 'report'"
                :disabled="!monthReady || !!p.printing.value"
                data-testid="print-report"
                @click="p.printReport(month)"
                >{{ t('rebateDocuments.print.reportAction') }}</MvButton
            >
        </div>
        <MvNotice v-if="p.error.value" variant="error">
            {{ p.error.value }}
            <RouterLink
                v-if="p.needsTemplate.value && canOpenTemplates"
                to="/commercial-terms/print-templates"
                >{{ t('rebateDocuments.print.openTemplates') }}</RouterLink
            >
        </MvNotice>
        <MvSkeleton v-if="p.loading.value && !p.documents.value.length" />
        <MvErrorState
            v-else-if="p.failed.value"
            :retry-label="t('common.retry')"
            :title="t('rebateDocuments.print.loadFailed')"
            :message="t('rebateDocuments.print.loadFailed')"
            @retry="p.reload"
        />
        <p v-else-if="!p.documents.value.length" class="print__hint">
            {{ t('rebateDocuments.print.empty') }}
        </p>
        <ul v-else class="print__list">
            <li v-for="doc in p.documents.value" :key="doc.uuid" class="print__item">
                <strong>
                    {{ t(`rebateDocuments.print.kind.${KINDS[doc.templateKind] ?? 'supplement'}`) }}
                    <template v-if="doc.number"> {{ formatDocumentNumber(doc.number) }}</template>
                    <template v-if="doc.reportMonth">
                        · {{ formatMonth(doc.reportMonth) }}</template
                    >
                </strong>
                <span>{{
                    doc.organizationName
                        ? t('rebateDocuments.print.printedFor', {
                              organization: doc.organizationName,
                          })
                        : t('rebateDocuments.print.noOrganization')
                }}</span>
                <span class="print__meta">
                    {{ t('rebateDocuments.print.issued', { name: doc.issuedByName, at: '' }) }}
                    <MvDateTimeCell :value="doc.issuedAt as string" />
                </span>
                <PrintedBodyNote :source="doc.bodySource" />
                <a :href="doc.downloadUrl" class="print__download">{{
                    t('rebateDocuments.print.download')
                }}</a>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.print__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.print__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 12px;
    margin-bottom: 8px;
}

.print__month {
    display: grid;
    gap: 4px;
}

.print__list {
    display: grid;
    gap: 10px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}

.print__item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    min-width: 0;
    overflow-wrap: anywhere;
}

.print__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

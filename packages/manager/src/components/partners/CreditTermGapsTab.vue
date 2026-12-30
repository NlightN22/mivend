<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { withEntityOptions } from '../../api/entityFilters';
import {
    creditTermGapKey,
    fetchAllCreditTermGaps,
    fetchCreditTermGaps,
} from '../../api/creditTermGaps';
import { usePagedWorklist, worklistFilter } from '../../composables/usePagedWorklist';
import { downloadCsv } from '../../utils/csv';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildCreditTermGapColumns } from './creditTermGapColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const baseColumns = buildCreditTermGapColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const list = usePagedWorklist(fetchCreditTermGaps, 'the payment term gaps', {
    columns: baseColumns,
    urlPrefix: 'ct',
});
const exportTruncated = ref(false);
const days = (value: number | null): string | number => value ?? '—';

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        href: item.contractId
            ? `/partners/${item.partnerId}?tab=finance&creditContract=${item.contractId}`
            : `/partners/${item.partnerId}?tab=finance`,
        partner: item.partnerName,
        number: item.partnerNumber,
        gap: t(creditTermGapKey(item.gapCode)),
        counterparty: item.counterpartyName ?? '—',
        contract: item.contractNumber ?? '—',
        contractDays: days(item.contractDays),
        counterpartyDays: days(item.counterpartyDays),
        partnerDays: days(item.partnerDays),
        manager: item.responsibleName || t('partners.defects.creditTerms.noManager'),
    })),
);

async function exportCsv(): Promise<void> {
    const { items, truncated } = await fetchAllCreditTermGaps(
        worklistFilter(list.conditions.value, baseColumns),
    );
    exportTruncated.value = truncated;
    downloadCsv(
        t('partners.defects.creditTerms.exportFile'),
        [
            'partner',
            'number',
            'gap',
            'counterparty',
            'contract',
            'contractDays',
            'counterpartyDays',
            'partnerDays',
            'manager',
        ].map(key => t(`partners.defects.creditTerms.columns.${key}`)),
        items.map(item => [
            item.partnerName,
            item.partnerNumber,
            t(creditTermGapKey(item.gapCode)),
            item.counterpartyName,
            item.contractNumber,
            item.contractDays,
            item.counterpartyDays,
            item.partnerDays,
            item.responsibleName,
        ]),
    );
}
</script>

<template>
    <div>
        <MvNotice v-if="exportTruncated" variant="warning" data-testid="credit-term-gaps-truncated">
            {{ t('partners.defects.creditTerms.exportTruncated') }}
        </MvNotice>
        <DefectWorklistTable
            :list="list"
            :columns="columns"
            :rows="rows"
            link-field="partner"
            :storage-key="`partner-credit-term-gaps-v1:${props.administratorId}`"
            :empty-text="t('partners.defects.creditTerms.empty')"
            :no-match-text="t('partners.defects.noMatch')"
            :failed-title="t('partners.defects.loadFailedTitle')"
            :failed-message="t('partners.defects.loadFailedMessage')"
        >
            <template #toolbar-end>
                <MvButton
                    size="sm"
                    variant="secondary"
                    data-testid="credit-term-gaps-export"
                    @click="exportCsv"
                >
                    {{ t('partners.defects.creditTerms.export') }}
                </MvButton>
            </template>
        </DefectWorklistTable>
    </div>
</template>

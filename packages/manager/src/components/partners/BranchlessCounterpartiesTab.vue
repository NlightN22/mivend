<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPermissionButton } from '@mivend/ui-kit';
import { withEntityOptions } from '../../api/entityFilters';
import { fetchBranchlessCounterparties } from '../../api/branchlessCounterparties';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import { usePermissionGate } from '../../composables/usePermissionGate';
import BranchAssignDialog from './BranchAssignDialog.vue';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildBranchlessColumns } from './branchlessColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const gate = usePermissionGate('ManageAccessControl');
const baseColumns = buildBranchlessColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const list = usePagedWorklist(
    fetchBranchlessCounterparties,
    'the counterparties without a branch',
    {
        columns: baseColumns,
        urlPrefix: 'bl',
    },
);
const picking = ref<{ id: string; name: string } | null>(null);
const done = ref(false);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: String(item.counterpartyId),
        href: `/customers/${item.counterpartyId}`,
        name: item.name,
        taxId: item.taxId || '—',
        partner: item.partnerNumber ? `${item.partnerNumber} ${item.partnerName}` : '—',
        manager: item.responsibleName || t('partners.defects.branchless.noManager'),
    })),
);

function changed(): void {
    picking.value = null;
    done.value = true;
    void list.reload();
}
</script>

<template>
    <div>
        <MvNotice v-if="done" variant="success" data-testid="branchless-assigned">{{
            t('partners.defects.branchless.assigned')
        }}</MvNotice>
        <DefectWorklistTable
            :list="list"
            :columns="columns"
            :rows="rows"
            link-field="name"
            :storage-key="`partner-branchless-v1:${props.administratorId}`"
            :empty-text="t('partners.defects.branchless.empty')"
            :no-match-text="t('partners.defects.noMatch')"
            :failed-title="t('partners.defects.loadFailedTitle')"
            :failed-message="t('partners.defects.loadFailedMessage')"
        >
            <template #cell-actions="{ row }">
                <MvPermissionButton
                    size="sm"
                    variant="secondary"
                    :allowed="gate.allowed.value"
                    :reason="t('partners.defects.branchless.noRight')"
                    data-testid="branchless-assign"
                    @click="picking = { id: row.id, name: String(row.name) }"
                    >{{ t('partners.defects.branchless.assign') }}</MvPermissionButton
                >
            </template>
        </DefectWorklistTable>
        <BranchAssignDialog
            v-if="picking"
            :counterparty-id="picking.id"
            :name="picking.name"
            @close="picking = null"
            @changed="changed"
        />
    </div>
</template>

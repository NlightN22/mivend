<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import type { SelectOption } from '@mivend/ui-kit';
import type { PartnerCommitmentFact } from '../../../api/partnerCommitmentTree';
import type { DraftContract } from '../../../utils/partnerCommitmentDraft';
import FactLine from './FactLine.vue';
import ScopeFields from './ScopeFields.vue';

defineProps<{
    row: DraftContract;
    contracts: SelectOption[];
    fact: PartnerCommitmentFact | null;
    kind: string;
    currency: string | null;
    editable: boolean;
}>();
defineEmits<{ remove: [] }>();
const { t } = useI18n();
</script>

<template>
    <div class="share" data-testid="partner-commitment-contract">
        <div class="share__fields" :inert="!editable">
            <MvFormField :label="t('partnerCommitmentTree.field.contract')">
                <MvSelect v-model="row.contractId" :options="contracts" :disabled="!editable" />
            </MvFormField>
            <ScopeFields :row="row" :disabled="!editable" />
            <MvFormField :label="t('partnerCommitmentTree.field.target')">
                <MvInput v-model="row.target" inputmode="numeric" :disabled="!editable" />
            </MvFormField>
            <MvFormField :label="t('partnerCommitmentTree.field.validFrom')">
                <MvDateField v-model="row.validFrom" />
            </MvFormField>
            <MvFormField :label="t('partnerCommitmentTree.field.validTo')">
                <MvDateField v-model="row.validTo" />
            </MvFormField>
        </div>
        <div class="share__foot">
            <FactLine v-if="fact" :fact="fact" :kind="kind" :currency="currency" />
            <MvButton v-if="editable" size="sm" variant="secondary" @click="$emit('remove')">{{
                t('partnerCommitmentTree.action.removeContract')
            }}</MvButton>
        </div>
    </div>
</template>

<style scoped>
.share {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.share__fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 12px;
}

.share__fields[inert] {
    opacity: 0.7;
}

.share__foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
}
</style>

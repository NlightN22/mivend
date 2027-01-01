<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPermissionButton, formatDocumentNumber } from '@mivend/ui-kit';
import { issueContractFileSheet, type ContractDocumentRow } from '../../api/contractDocuments';
import {
    isTemplateMissingOrUnapproved,
    printTemplateErrorMessage,
} from '../../api/printTemplateErrors';
import { usePermissionGate } from '../../composables/usePermissionGate';

const props = defineProps<{
    fileUuid: string;
    sheet: ContractDocumentRow | undefined;
    canOpenTemplates: boolean;
}>();
const emit = defineEmits<{ issued: [] }>();
const { t } = useI18n();
const gate = usePermissionGate('ManageContractFiles');

const busy = ref(false);
const error = ref('');
const needsTemplate = ref(false);

async function issue(): Promise<void> {
    busy.value = true;
    error.value = '';
    needsTemplate.value = false;
    try {
        await issueContractFileSheet(props.fileUuid);
        emit('issued');
    } catch (e) {
        needsTemplate.value = isTemplateMissingOrUnapproved(e);
        error.value = printTemplateErrorMessage(e, (k, params) => t(k, params));
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div class="file-sheet">
        <a v-if="sheet" :href="sheet.downloadUrl" data-testid="sheet-download">
            {{
                t('customers.contracts.confirmation.sheet.download', {
                    number: formatDocumentNumber(sheet.number),
                })
            }}
        </a>
        <MvPermissionButton
            v-else
            size="sm"
            variant="secondary"
            :allowed="gate.allowed.value"
            :reason="gate.reason.value"
            :disabled="busy"
            @click="issue"
        >
            {{ t('customers.contracts.confirmation.sheet.issue') }}
        </MvPermissionButton>
        <MvNotice v-if="needsTemplate" variant="warning" data-testid="sheet-needs-template">
            {{ t('customers.contracts.confirmation.sheet.needsTemplate') }}
            <router-link v-if="canOpenTemplates" to="/commercial-terms/print-templates">
                {{ t('contracts.forms.openTemplates') }}
            </router-link>
        </MvNotice>
        <MvNotice v-else-if="error" variant="error">{{ error }}</MvNotice>
    </div>
</template>

<style scoped>
.file-sheet {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
}
</style>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvSkeleton } from '@mivend/ui-kit';
import { fetchPrintTemplates } from '../../api/printTemplates';
import CommercialTermsShell from '../../components/commercial-terms/CommercialTermsShell.vue';
import PrintTemplateCard from '../../components/print-templates/PrintTemplateCard.vue';
import { useSettingsCatalog } from '../../composables/useSettingsCatalog';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const auth = useAuthStore();
const { items, loading, failed, reload } = useSettingsCatalog(fetchPrintTemplates);
</script>

<template>
    <CommercialTermsShell
        term="printTemplate"
        :title="t('printTemplates.title')"
        :hint="t('printTemplates.hint')"
    >
        <MvSkeleton v-if="loading && !items.length" />
        <MvErrorState
            v-else-if="failed"
            :retry-label="t('common.retry')"
            :title="t('printTemplates.loadFailed')"
            :message="t('printTemplates.loadFailed')"
            @retry="reload"
        />
        <div v-else class="print-templates">
            <PrintTemplateCard
                v-for="template in items"
                :key="`${template.kind}:${template.language}`"
                :template="template"
                :can-upload="auth.hasPermission('ManageDocumentTemplates')"
                :can-approve="auth.hasPermission('ApproveDocumentTemplate')"
                @changed="reload"
            />
        </div>
    </CommercialTermsShell>
</template>

<style scoped>
.print-templates {
    display: grid;
    gap: 16px;
    grid-template-columns: minmax(0, 1fr);
}
</style>

<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import {
    MvButton,
    MvDateTimeCell,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSkeleton,
} from '@mivend/ui-kit';
import { useRebateSupplementPrint } from '../../composables/useRebateSupplementPrint';

const props = defineProps<{ uuid: string; canPrint: boolean; canOpenTemplates: boolean }>();
const { t } = useI18n();
const p = useRebateSupplementPrint(toRef(props, 'uuid'));
</script>

<template>
    <MvPanel :title="t('rebateDocuments.print.title')" data-testid="rebate-supplement-print">
        <p class="print__hint">{{ t('rebateDocuments.print.hint') }}</p>
        <MvButton
            v-if="canPrint"
            native-type="button"
            :loading="p.printing.value"
            data-testid="print-supplement"
            @click="p.print"
            >{{
                p.printing.value
                    ? t('rebateDocuments.print.printing')
                    : t('rebateDocuments.print.action')
            }}</MvButton
        >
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
                <strong>{{
                    doc.organizationName
                        ? t('rebateDocuments.print.printedFor', {
                              organization: doc.organizationName,
                          })
                        : t('rebateDocuments.print.noOrganization')
                }}</strong>
                <span class="print__meta">
                    {{ t('rebateDocuments.print.issued', { name: doc.issuedByName, at: '' }) }}
                    <MvDateTimeCell :value="doc.issuedAt as string" />
                </span>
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

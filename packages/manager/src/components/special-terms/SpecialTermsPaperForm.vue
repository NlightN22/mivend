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
    formatDocumentNumber,
} from '@mivend/ui-kit';
import { useSpecialTermsPaperForm } from '../../composables/useSpecialTermsPaperForm';
import PrintedBodyNote from '../print-templates/PrintedBodyNote.vue';

const props = defineProps<{
    entryId: string;
    termsNumber: string;
    canPrint: boolean;
    canOpenTemplates: boolean;
}>();
const { t } = useI18n();
const p = useSpecialTermsPaperForm(toRef(props, 'entryId'));
</script>

<template>
    <MvPanel :title="t('specialTermsForm.title')" data-testid="special-terms-paper-form">
        <p class="paper__hint">{{ t('specialTermsForm.hint') }}</p>
        <div class="paper__actions">
            <MvButton
                native-type="button"
                :disabled="!canPrint || !!p.printing.value"
                :loading="p.printing.value === 'filled'"
                data-testid="print-terms-form"
                @click="p.printFilled"
                >{{ t('specialTermsForm.print') }}</MvButton
            >
            <MvButton
                native-type="button"
                variant="secondary"
                :disabled="!canPrint || !!p.printing.value"
                :loading="p.printing.value === 'blank'"
                data-testid="print-blank-form"
                @click="p.printBlank"
                >{{ t('specialTermsForm.printBlank') }}</MvButton
            >
        </div>
        <p v-if="!canPrint" class="paper__hint" data-testid="print-needs-right">
            {{ t('specialTermsForm.needsRight') }}
        </p>
        <MvNotice v-if="p.error.value" variant="error">
            {{ p.error.value }}
            <RouterLink
                v-if="p.needsTemplate.value && canOpenTemplates"
                to="/commercial-terms/print-templates"
                >{{ t('specialTermsForm.openTemplates') }}</RouterLink
            >
        </MvNotice>
        <MvSkeleton v-if="p.loading.value && !p.forms.value.length" />
        <MvErrorState
            v-else-if="p.failed.value"
            :retry-label="t('common.retry')"
            :title="t('specialTermsForm.loadFailed')"
            :message="t('specialTermsForm.loadFailed')"
            @retry="p.reload"
        />
        <p v-else-if="!p.forms.value.length" class="paper__hint">
            {{ t('specialTermsForm.empty') }}
        </p>
        <ul v-else class="paper__list">
            <li
                v-for="form in p.forms.value"
                :key="form.uuid"
                class="paper__item"
                data-testid="paper-form-row"
            >
                <strong>{{
                    t('specialTermsForm.form', {
                        number: `${formatDocumentNumber(termsNumber)}-${form.number}`,
                    })
                }}</strong>
                <span class="paper__meta">
                    {{ t('specialTermsForm.issued', { name: form.issuedByName }) }}
                    <MvDateTimeCell :value="form.issuedAt as string" />
                </span>
                <PrintedBodyNote :source="form.bodySource" />
                <a :href="form.downloadUrl" class="paper__download">{{
                    t('specialTermsForm.download')
                }}</a>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.paper__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.paper__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    margin-bottom: 8px;
}

.paper__list {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.paper__item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
}

.paper__meta {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

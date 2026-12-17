import { onMounted, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchRebateDocuments,
    printRebateSupplement,
    type RebateDocument,
} from '../api/rebateDocuments';
import {
    printTemplateErrorMessage,
    isTemplateMissingOrUnapproved,
} from '../api/printTemplateErrors';

// Printed supplements of the agreement, newest first, and the print of a new one from the approved template.
export function useRebateSupplementPrint(agreementUuid: Ref<string>) {
    const { t, te } = useI18n();
    const placeholderName = (code: string): string =>
        te(`printTemplates.placeholders.names.${code}`)
            ? t(`printTemplates.placeholders.names.${code}`)
            : code;
    const documents = shallowRef<RebateDocument[]>([]);
    const failed = ref(false);
    const printing = ref(false);
    const error = ref('');
    const needsTemplate = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchRebateDocuments(agreementUuid.value) };
            } catch (e) {
                console.warn('[rebate-documents] printed documents not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            documents.value = result?.value ?? [];
        },
    );
    onMounted(() => void run());

    async function print(): Promise<void> {
        printing.value = true;
        error.value = '';
        needsTemplate.value = false;
        try {
            await printRebateSupplement(agreementUuid.value);
            await run();
        } catch (e) {
            error.value = printTemplateErrorMessage(
                e,
                (key, params) => t(key, params),
                placeholderName,
            );
            needsTemplate.value = isTemplateMissingOrUnapproved(e);
        } finally {
            printing.value = false;
        }
    }

    return { documents, loading, failed, printing, error, needsTemplate, reload: run, print };
}

import { onMounted, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchRebateDocuments,
    printRebateAnnex,
    printRebateReport,
    printRebateSupplement,
    type RebateDocument,
} from '../api/rebateDocuments';
import {
    printTemplateErrorMessage,
    isTemplateMissingOrUnapproved,
} from '../api/printTemplateErrors';

// Printed documents of the agreement, newest first, and the print of a new one from its approved template.
export function useRebateSupplementPrint(agreementUuid: Ref<string>) {
    const { t, te } = useI18n();
    const placeholderName = (code: string): string =>
        te(`printTemplates.placeholders.names.${code}`)
            ? t(`printTemplates.placeholders.names.${code}`)
            : code;
    const documents = shallowRef<RebateDocument[]>([]);
    const failed = ref(false);
    const printing = ref<'' | 'supplement' | 'annex' | 'report'>('');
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

    async function issue(
        what: 'supplement' | 'annex' | 'report',
        send: () => Promise<unknown>,
    ): Promise<void> {
        printing.value = what;
        error.value = '';
        needsTemplate.value = false;
        try {
            await send();
            await run();
        } catch (e) {
            error.value = printTemplateErrorMessage(
                e,
                (key, params) => t(key, params),
                placeholderName,
            );
            needsTemplate.value = isTemplateMissingOrUnapproved(e);
        } finally {
            printing.value = '';
        }
    }

    const print = (): Promise<void> =>
        issue('supplement', () => printRebateSupplement(agreementUuid.value));
    const printAnnex = (): Promise<void> =>
        issue('annex', () => printRebateAnnex(agreementUuid.value));
    const printReport = (month: string): Promise<void> =>
        issue('report', () => printRebateReport(agreementUuid.value, month));

    return {
        documents,
        loading,
        failed,
        printing,
        error,
        needsTemplate,
        reload: run,
        print,
        printAnnex,
        printReport,
    };
}

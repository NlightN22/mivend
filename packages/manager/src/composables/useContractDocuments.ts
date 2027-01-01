import { onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchContractDocuments,
    printContractDocument,
    type ContractDocumentRow,
    type ContractFormKind,
} from '../api/contractDocuments';
import { AdminApiError } from '../api/client';
import {
    isTemplateMissingOrUnapproved,
    printTemplateErrorMessage,
} from '../api/printTemplateErrors';

function missingCodes(e: unknown): string[] {
    if (!(e instanceof AdminApiError) || e.code !== 'TEMPLATE_VALUE_MISSING') return [];
    const names = e.extensions?.names;
    return Array.isArray(names) ? names.map(String) : [];
}

export interface ContractDocumentsState {
    documents: ShallowRef<ContractDocumentRow[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    printing: Ref<ContractFormKind | ''>;
    error: Ref<string>;
    // Placeholder codes the last refused print could not fill, for the panel to name and link.
    missing: Ref<string[]>;
    needsTemplate: Ref<boolean>;
    reload: () => Promise<void>;
    print: (kind: ContractFormKind, amendmentId?: string | null) => Promise<void>;
}

// Printed forms of one contract, newest first, and the print of a new one from its approved template.
export function useContractDocuments(contractId: Ref<string>): ContractDocumentsState {
    const { t, te } = useI18n();
    const placeholderName = (code: string): string =>
        te(`printTemplates.placeholders.names.${code}`)
            ? t(`printTemplates.placeholders.names.${code}`)
            : code;
    const documents = shallowRef<ContractDocumentRow[]>([]);
    const failed = ref(false);
    const printing = ref<ContractFormKind | ''>('');
    const error = ref('');
    const missing = ref<string[]>([]);
    const needsTemplate = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchContractDocuments(contractId.value) };
            } catch (e) {
                console.warn('[contract-documents] printed forms not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            documents.value = result?.value ?? [];
        },
    );
    onMounted(() => void run());

    async function print(kind: ContractFormKind, amendmentId: string | null = null): Promise<void> {
        printing.value = kind;
        error.value = '';
        missing.value = [];
        needsTemplate.value = false;
        try {
            await printContractDocument(contractId.value, kind, amendmentId);
            await run();
        } catch (e) {
            missing.value = missingCodes(e);
            if (missing.value.length === 0)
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

    return {
        documents,
        loading,
        failed,
        printing,
        error,
        missing,
        needsTemplate,
        reload: run,
        print,
    };
}

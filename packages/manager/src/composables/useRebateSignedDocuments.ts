import { onMounted, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSignedDocuments,
    uploadSignedDocument,
    type SignedDocuments,
} from '../api/rebateDocuments';
import { contractFileErrorMessage } from '../api/contractFileErrors';
import { AdminApiError } from '../api/client';

const UPLOAD_ERROR_KEYS: Record<string, string> = {
    CONTRACT_FILE_SUBJECT_KIND_MISMATCH: 'rebateDocuments.errors.subjectKindMismatch',
    CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE: 'rebateDocuments.errors.subjectNotAttachable',
};

// Required, attached and missing signed documents of the agreement's covered contracts, and the upload of a missing one.
export function useRebateSignedDocuments(agreementUuid: Ref<string>, onChanged: () => void) {
    const { t } = useI18n();
    const data = shallowRef<SignedDocuments | null>(null);
    const failed = ref(false);
    const uploadError = ref('');
    const uploading = ref('');

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchSignedDocuments(agreementUuid.value) };
            } catch (e) {
                console.warn('[rebate-documents] signed documents not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            data.value = result?.value ?? null;
        },
    );
    onMounted(() => void run());

    async function upload(contractId: string, kind: string, file: File): Promise<void> {
        uploading.value = `${contractId}:${kind}`;
        uploadError.value = '';
        try {
            await uploadSignedDocument(contractId, kind, agreementUuid.value, file);
            await run();
            onChanged();
        } catch (e) {
            const key =
                e instanceof AdminApiError && e.code ? UPLOAD_ERROR_KEYS[e.code] : undefined;
            uploadError.value = key
                ? t(key)
                : contractFileErrorMessage(e, (k, params) => t(k, params));
        } finally {
            uploading.value = '';
        }
    }

    return { data, loading, failed, uploadError, uploading, reload: run, upload };
}

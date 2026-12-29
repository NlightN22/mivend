import { onMounted, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSignedPaper,
    uploadSignedPaper,
    type SignedPaper,
} from '../api/specialTermsSignedPaper';
import { contractFileErrorMessage } from '../api/contractFileErrors';

// The signed paper of a customer-signed commitment on the contract of the linked commitment, and the upload of a missing one.
export function useSpecialTermsSignedPaper(entryId: Ref<string>) {
    const { t } = useI18n();
    const paper = shallowRef<SignedPaper | null>(null);
    const failed = ref(false);
    const uploading = ref(false);
    const uploadError = ref('');

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchSignedPaper(entryId.value) };
            } catch (e) {
                console.warn('[special-terms-signed-paper] not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            paper.value = result?.value ?? null;
        },
    );
    onMounted(() => void run());

    async function upload(kind: string, file: File): Promise<void> {
        if (!paper.value) return;
        uploading.value = true;
        uploadError.value = '';
        try {
            await uploadSignedPaper(paper.value, kind, file);
            await run();
        } catch (e) {
            uploadError.value = contractFileErrorMessage(e, (k, params) => t(k, params));
        } finally {
            uploading.value = false;
        }
    }

    return { paper, loading, failed, uploading, uploadError, reload: run, upload };
}

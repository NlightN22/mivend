import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    approvePrintTemplate,
    fetchPrintTemplateBody,
    uploadPrintTemplate,
    type PrintTemplateBody,
} from '../api/printTemplates';
import { printTemplateErrorMessage } from '../api/printTemplateErrors';

// One template kind and language: upload, read the stored body, approve exactly the body that was read.
export function usePrintTemplateCard(kind: string, language: string, onChanged: () => void) {
    const { t } = useI18n();
    const busy = ref(false);
    const error = ref('');
    const done = ref('');
    const body = ref<PrintTemplateBody | null>(null);

    async function run(work: () => Promise<void>): Promise<void> {
        busy.value = true;
        error.value = '';
        done.value = '';
        try {
            await work();
        } catch (e) {
            error.value = printTemplateErrorMessage(e, (key, params) => t(key, params));
        } finally {
            busy.value = false;
        }
    }

    const read = (): Promise<void> =>
        run(async () => {
            body.value = await fetchPrintTemplateBody(kind, language);
        });

    const upload = (file: File): Promise<void> =>
        run(async () => {
            await uploadPrintTemplate(kind, language, file);
            body.value = null;
            done.value = t('printTemplates.done.uploaded');
            onChanged();
        });

    const approve = (): Promise<void> =>
        run(async () => {
            if (!body.value) return;
            try {
                await approvePrintTemplate(kind, language, body.value.bodySha256);
            } catch (e) {
                body.value = null;
                throw e;
            }
            done.value = t('printTemplates.done.approved');
            onChanged();
        });

    const hide = (): void => {
        body.value = null;
    };

    return { busy, error, done, body, read, upload, approve, hide };
}

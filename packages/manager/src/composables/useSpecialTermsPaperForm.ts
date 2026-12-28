import { onMounted, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchSpecialTermsForms,
    printBlankSpecialTermsForm,
    printSpecialTermsForm,
    type SpecialTermsFormView,
} from '../api/specialTermsForm';
import {
    isTemplateMissingOrUnapproved,
    printTemplateErrorMessage,
} from '../api/printTemplateErrors';

// The printed paper forms of one special terms row, newest first, and the print of a new one from the approved template.
export function useSpecialTermsPaperForm(entryId: Ref<string>) {
    const { t, te } = useI18n();
    const placeholderName = (code: string): string =>
        te(`printTemplates.placeholders.names.${code}`)
            ? t(`printTemplates.placeholders.names.${code}`)
            : code;
    const forms = shallowRef<SpecialTermsFormView[]>([]);
    const failed = ref(false);
    const printing = ref<'' | 'filled' | 'blank'>('');
    const error = ref('');
    const needsTemplate = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchSpecialTermsForms(entryId.value) };
            } catch (e) {
                console.warn('[special-terms-form] printed forms not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            forms.value = result?.value ?? [];
        },
    );
    onMounted(() => void run());

    async function issue(what: 'filled' | 'blank', send: () => Promise<unknown>): Promise<void> {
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

    return {
        forms,
        loading,
        failed,
        printing,
        error,
        needsTemplate,
        reload: run,
        printFilled: (): Promise<void> =>
            issue('filled', () => printSpecialTermsForm(entryId.value)),
        printBlank: (): Promise<void> => issue('blank', () => printBlankSpecialTermsForm()),
    };
}

import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    createMechanismTemplate,
    createMechanismTemplateVersion,
    fetchMechanismTemplate,
    fetchMechanismTemplateOptions,
    publishMechanismTemplate,
    retireMechanismTemplate,
    updateMechanismTemplateDraft,
    type MechanismTemplate,
    type MechanismTemplateOptions,
} from '../api/mechanismTemplate';
import {
    emptyTemplateForm,
    formFromTemplate,
    formToInput,
    parseTemplateError,
    type TemplateForm,
} from '../utils/mechanismTemplate';
import { useMechanismTemplateLabels } from './useMechanismTemplateLabels';

export const NEW_TEMPLATE = 'new';

export function useMechanismTemplatePage(uuid: Ref<string>) {
    const { t, te } = useI18n();
    const router = useRouter();
    const { code } = useMechanismTemplateLabels();
    const template = shallowRef<MechanismTemplate | null>(null);
    const options = shallowRef<MechanismTemplateOptions | null>(null);
    const form = ref<TemplateForm>(emptyTemplateForm());
    const failed = ref(false);
    const busy = ref('');
    const errors = ref<string[]>([]);
    const saved = ref('');

    function show(next: MechanismTemplate | null): void {
        template.value = next;
        form.value =
            next && options.value
                ? formFromTemplate(next, options.value.fields)
                : emptyTemplateForm();
    }

    const { loading, run } = useLatestRequest(
        async () => {
            const id = uuid.value;
            try {
                const [opts, tpl] = await Promise.all([
                    fetchMechanismTemplateOptions(),
                    id === NEW_TEMPLATE ? null : fetchMechanismTemplate(id),
                ]);
                return { opts, tpl, missing: id !== NEW_TEMPLATE && !tpl };
            } catch (e) {
                console.warn('[mechanism-template] could not load:', e);
                return null;
            }
        },
        result => {
            failed.value = !result || result.missing;
            if (!result) return;
            options.value = result.opts;
            show(result.tpl);
        },
    );
    watch(
        uuid,
        id => {
            // A save that has just opened the new version already holds it.
            if (template.value?.uuid === id) return;
            errors.value = [];
            saved.value = '';
            void run();
        },
        { immediate: true },
    );

    function describe(error: unknown): string[] {
        const parsed = parseTemplateError(error instanceof Error ? error.message : '');
        if (!parsed) return [t('mechanismTemplate.errors.generic')];
        const key = (name: string) => `mechanismTemplate.errors.${name}`;
        const names = parsed.issues.length ? parsed.issues : [parsed.code];
        return names.map(n => (te(key(n)) ? t(key(n)) : t(key('generic'))));
    }

    async function act(action: string, work: () => Promise<MechanismTemplate>): Promise<void> {
        busy.value = action;
        errors.value = [];
        saved.value = '';
        try {
            const next = await work();
            show(next);
            saved.value = action;
            if (next.uuid !== uuid.value) {
                await router.replace(`/settings/commercial-terms/templates/${next.uuid}`);
            }
        } catch (e) {
            console.warn(`[mechanism-template] ${action} failed:`, e);
            errors.value = describe(e);
        } finally {
            busy.value = '';
        }
    }

    // Saves what is on screen; null after reporting an unreadable number.
    async function store(): Promise<MechanismTemplate | null> {
        const read = formToInput(form.value, options.value!.fields);
        if ('unreadable' in read) {
            throw new Error(
                t('mechanismTemplate.errors.unreadable', { field: code('field', read.unreadable) }),
            );
        }
        const current = template.value;
        return current
            ? updateMechanismTemplateDraft(current.uuid, current.revision, read.input)
            : createMechanismTemplate(read.input);
    }

    const unreadable = (): boolean => {
        const read = formToInput(form.value, options.value!.fields);
        if (!('unreadable' in read)) return false;
        errors.value = [
            t('mechanismTemplate.errors.unreadable', { field: code('field', read.unreadable) }),
        ];
        return true;
    };

    const editable = computed(() => !template.value || template.value.status === 'draft');

    return {
        template,
        options,
        form,
        loading,
        failed,
        busy,
        errors,
        saved,
        editable,
        reload: () => void run(),
        save: async (): Promise<void> => {
            if (!unreadable()) await act('saved', async () => (await store())!);
        },
        publish: async (): Promise<void> => {
            if (unreadable()) return;
            await act('published', async () => {
                const draft = (await store())!;
                // Shown first, so a refused publication leaves the saved draft and its new revision on screen.
                template.value = draft;
                if (draft.uuid !== uuid.value) {
                    await router.replace(`/settings/commercial-terms/templates/${draft.uuid}`);
                }
                return publishMechanismTemplate(draft.uuid, draft.revision);
            });
        },
        newVersion: (): Promise<void> =>
            act('versionCreated', () => createMechanismTemplateVersion(template.value!.uuid)),
        retire: (): Promise<void> =>
            act('retired', () => retireMechanismTemplate(template.value!.uuid)),
    };
}

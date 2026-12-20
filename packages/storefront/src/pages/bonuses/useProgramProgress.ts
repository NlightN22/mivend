import { ref, type Ref } from 'vue';
import { shopApi, ShopApiError } from '../../api/client';
import {
    AcceptRebateProgramTermsDocument,
    ApplyForRebateProgramDocument,
    RebateProgramsForMeDocument,
    type RebateProgramsForMeQuery,
} from '../../api/generated/graphql';

export type BonusProgram = RebateProgramsForMeQuery['rebateProgramsForMe'][number];

const ERROR_CODE = /rebate\.([A-Z_]+)/;

export function useProgramProgress(): {
    programs: Ref<BonusProgram[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    accepting: Ref<string | null>;
    acceptError: Ref<Record<string, string>>;
    acceptedAt: Ref<Record<string, string>>;
    load: () => Promise<void>;
    accept: (program: BonusProgram) => Promise<boolean>;
    applying: Ref<string | null>;
    applyError: Ref<Record<string, string>>;
    apply: (program: { uuid: string }, comment: string) => Promise<boolean>;
} {
    const programs = ref<BonusProgram[]>([]);
    const loading = ref(true);
    const failed = ref(false);
    const accepting = ref<string | null>(null);
    const acceptError = ref<Record<string, string>>({});
    const acceptedAt = ref<Record<string, string>>({});

    const applying = ref<string | null>(null);
    const applyError = ref<Record<string, string>>({});

    async function apply(program: { uuid: string }, comment: string): Promise<boolean> {
        applying.value = program.uuid;
        const rest = { ...applyError.value };
        delete rest[program.uuid];
        applyError.value = rest;
        try {
            await shopApi(ApplyForRebateProgramDocument, {
                programUuid: program.uuid,
                comment: comment.trim() || null,
            });
            await load();
            return true;
        } catch (e) {
            const code =
                (e instanceof ShopApiError && ERROR_CODE.exec(e.message)?.[1]) || 'UNAVAILABLE';
            applyError.value = { ...applyError.value, [program.uuid]: code };
            console.error('[useProgramProgress] apply', e);
            return false;
        } finally {
            applying.value = null;
        }
    }

    async function load(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const { rebateProgramsForMe } = await shopApi(RebateProgramsForMeDocument, {});
            programs.value = rebateProgramsForMe;
        } catch (e) {
            console.error('[useProgramProgress]', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    async function accept(program: BonusProgram): Promise<boolean> {
        accepting.value = program.uuid;
        const rest = { ...acceptError.value };
        delete rest[program.uuid];
        acceptError.value = rest;
        try {
            const { acceptRebateProgramTerms } = await shopApi(AcceptRebateProgramTermsDocument, {
                programUuid: program.uuid,
                termsVersion: program.termsVersion,
            });
            acceptedAt.value = {
                ...acceptedAt.value,
                [program.uuid]: acceptRebateProgramTerms.acceptedAt,
            };
            await load();
            return true;
        } catch (e) {
            const code = (e instanceof ShopApiError && ERROR_CODE.exec(e.message)?.[1]) || 'FAILED';
            acceptError.value = { ...acceptError.value, [program.uuid]: code };
            if (code === 'TERMS_VERSION_CHANGED') await load();
            else console.error('[useProgramProgress] accept', e);
            return false;
        } finally {
            accepting.value = null;
        }
    }

    return {
        programs,
        loading,
        failed,
        accepting,
        acceptError,
        acceptedAt,
        load,
        accept,
        applying,
        applyError,
        apply,
    };
}

import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    RebateProgramsForMeDocument,
    type RebateProgramsForMeQuery,
} from '../../api/generated/graphql';

export type BonusProgram = RebateProgramsForMeQuery['rebateProgramsForMe'][number];

export function useProgramProgress(): {
    programs: Ref<BonusProgram[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
} {
    const programs = ref<BonusProgram[]>([]);
    const loading = ref(true);
    const failed = ref(false);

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

    return { programs, loading, failed, load };
}

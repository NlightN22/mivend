import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    RebateOpenProgramsForMeDocument,
    type RebateOpenProgramsForMeQuery,
} from '../../api/generated/graphql';

export type OpenProgram = RebateOpenProgramsForMeQuery['rebateOpenProgramsForMe'][number];

export function useOpenPrograms(): {
    open: Ref<OpenProgram[]>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
} {
    const open = ref<OpenProgram[]>([]);
    const failed = ref(false);

    async function load(): Promise<void> {
        failed.value = false;
        try {
            const { rebateOpenProgramsForMe } = await shopApi(RebateOpenProgramsForMeDocument, {});
            open.value = rebateOpenProgramsForMe;
        } catch (e) {
            console.error('[useOpenPrograms]', e);
            failed.value = true;
        }
    }

    return { open, failed, load };
}

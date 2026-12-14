import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ownershipArg, toOwnership, type Ownership } from '../api/ownership';
import {
    fetchProgramTemplates,
    fetchRebatePrograms,
    REBATE_PROGRAM_TAKE,
    type RebateProgram,
    type RebateProgramTemplate,
} from '../api/rebateProgram';
import { isListFull } from '../utils/rebateProgramView';

export function useRebatePrograms() {
    const route = useRoute();
    const router = useRouter();
    const ownership = ref<Ownership>(toOwnership(route.query.own));
    const items = ref<RebateProgram[]>([]);
    const loading = ref(false);
    const failed = ref(false);
    const full = ref(false);
    const templates = ref<RebateProgramTemplate[]>([]);

    async function reload(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            [items.value, templates.value] = await Promise.all([
                fetchRebatePrograms(ownershipArg(ownership.value)),
                fetchProgramTemplates(),
            ]);
            full.value = isListFull(items.value, REBATE_PROGRAM_TAKE);
        } catch (e) {
            failed.value = true;
            console.warn('[commercial-terms] could not load the rebate programs:', e);
        } finally {
            loading.value = false;
        }
    }

    watch(ownership, own => {
        void router.replace({ query: { ...route.query, own: ownershipArg(own) } });
        void reload();
    });
    onMounted(reload);
    return {
        items,
        templates,
        loading,
        failed,
        full,
        ownership,
        take: REBATE_PROGRAM_TAKE,
        reload,
    };
}

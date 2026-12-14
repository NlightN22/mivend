import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    fetchRebateAgreement,
    fetchRebateProgress,
    fetchRebateSettlements,
    fetchRebateTemplates,
    type RebateAgreement,
    type RebateProgress,
    type RebateSettlement,
    type RebateTemplate,
} from '../api/rebate';
import { fetchPartner } from '../api/partners';

export interface RebatePartnerRef {
    uuid: string;
    id: string | null;
    name: string | null;
}

interface PageData {
    agreement: RebateAgreement | null;
    templates: RebateTemplate[];
    progress: RebateProgress | null;
    settlements: RebateSettlement[];
}

const EMPTY: PageData = { agreement: null, templates: [], progress: null, settlements: [] };

// The agreement page: one atomic read of the agreement and what its status shows (templates for a draft, progress when live, settlements).
export function useRebateAgreementPage(uuid: Ref<string | null>) {
    const data = shallowRef<PageData>(EMPTY);
    const failed = ref(false);
    const notFound = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string | null): Promise<PageData | null> => {
            try {
                if (!id) return { ...EMPTY, templates: await fetchRebateTemplates() };
                const agreement = await fetchRebateAgreement(id);
                if (!agreement) return EMPTY;
                const live = agreement.status === 'active' || agreement.status === 'suspended';
                const [templates, progress, settlements] = await Promise.all([
                    agreement.status === 'draft' ? fetchRebateTemplates() : Promise.resolve([]),
                    live ? fetchRebateProgress(id) : Promise.resolve(null),
                    fetchRebateSettlements(id),
                ]);
                return { agreement, templates, progress, settlements };
            } catch (e) {
                console.warn('[commercial-terms] could not load the rebate agreement page:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            data.value = result ?? EMPTY;
            notFound.value = !!uuid.value && result !== null && result.agreement === null;
        },
    );
    const reload = (): void => {
        cancel();
        void run(uuid.value);
    };
    watch(uuid, reload, { immediate: true });
    return { data: computed(() => data.value), loading, failed, notFound, reload };
}

// A new agreement starts from the partner the link names; its card gives the name.
export async function resolveNewPartner(
    uuid: string | null,
    id: string | null,
): Promise<RebatePartnerRef | null> {
    if (!uuid || !id) return null;
    try {
        const card = await fetchPartner(id);
        return card ? { uuid: card.uuid, id: card.id, name: card.name } : null;
    } catch (e) {
        console.warn('[commercial-terms] could not load the partner:', e);
        return null;
    }
}

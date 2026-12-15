import { onMounted, ref, type Ref } from 'vue';
import { conditionsToQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { LIVE_TERM_STATUSES } from '../utils/partnerTermsLinks';
import {
    countMarketing,
    countRebates,
    countSpecialTerms,
    type CountResult,
} from '../api/commercialTermsOverview';

export interface OverviewCounter {
    key: string;
    path: string;
    // Null while loading or when the count could not be read.
    result: CountResult | null;
    failed: boolean;
}

export interface OverviewAttention extends OverviewCounter {
    labelKey: string;
}

export interface CommercialTermsOverview {
    counters: Ref<OverviewCounter[]>;
    attention: Ref<OverviewAttention[]>;
    loading: Ref<boolean>;
    load: () => Promise<void>;
}

type Has = (permission: string) => boolean;

async function settle<T>(run: () => Promise<T>): Promise<T | null> {
    try {
        return await run();
    } catch (e) {
        console.warn('[commercial-terms] overview counter failed:', e);
        return null;
    }
}

const entry = (key: string, path: string, result: CountResult | undefined): OverviewCounter => ({
    key,
    path,
    result: result ?? null,
    failed: result === undefined,
});

export function useCommercialTermsOverview(has: Has): CommercialTermsOverview {
    const counters = ref<OverviewCounter[]>([]);
    const attention = ref<OverviewAttention[]>([]);
    const loading = ref(false);

    async function load(): Promise<void> {
        loading.value = true;
        const [special, rebates, marketing] = await Promise.all([
            has('ReadCatalog') ? settle(countSpecialTerms) : null,
            has('ReadRebate') && has('ReadPartners') ? settle(() => countRebates()) : null,
            has('ReadCatalog') ? settle(countMarketing) : null,
        ]);
        const nextCounters: OverviewCounter[] = [];
        const nextAttention: OverviewAttention[] = [];
        if (has('ReadCatalog')) {
            nextCounters.push(
                entry('specialTerms', '/commercial-terms/special-terms', special?.active),
            );
        }
        if (has('ReadRebate')) {
            nextCounters.push(entry('rebates', '/commercial-terms/rebates', rebates?.active));
        }
        if (has('ReadCatalog')) {
            nextCounters.push(entry('marketing', '/commercial-terms/marketing', marketing?.active));
        }
        const att = (labelKey: string, path: string, result: CountResult | undefined): void => {
            if (result && result.total === 0) return;
            nextAttention.push({ ...entry(labelKey, path, result), labelKey });
        };
        if (has('ReadCatalog')) {
            att(
                'commercialTerms.overview.attention.specialExpiring',
                '/commercial-terms/special-terms',
                special?.expiring,
            );
            att(
                'commercialTerms.overview.attention.specialBelowFloor',
                `/commercial-terms/special-terms?${new URLSearchParams({
                    filters: conditionsToQuery([
                        { columnKey: 'belowFloor', operator: 'isTrue', value: '' },
                        { columnKey: 'status', operator: 'in', value: LIVE_TERM_STATUSES },
                    ]),
                }).toString()}`,
                special?.belowFloor,
            );
            att(
                'commercialTerms.overview.attention.specialPending',
                '/commercial-terms/special-terms',
                special?.pending,
            );
        }
        if (has('ReadRebate')) {
            att(
                'commercialTerms.overview.attention.rebatesEnding',
                '/commercial-terms/rebates',
                rebates?.ending,
            );
            att(
                'commercialTerms.overview.attention.rebateDrafts',
                '/commercial-terms/rebates',
                rebates?.drafts,
            );
        }
        counters.value = nextCounters;
        attention.value = nextAttention;
        loading.value = false;
    }

    onMounted(load);
    return { counters, attention, loading, load };
}

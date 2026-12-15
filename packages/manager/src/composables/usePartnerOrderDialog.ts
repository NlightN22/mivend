import { useLatestRequest } from '@mivend/ui-kit';
import { ref, watch, type Ref } from 'vue';
import { fetchPartnerCounterparties, type PartnerCounterpartyItem } from '../api/partners';
import { fetchActingTradingPoints, type ActingTradingPoint } from '../api/partnerOrder';
import type { PartnerRef } from './usePartnerStructureDialog';

export const ORDER_COUNTERPARTIES_TAKE = 10;
const SEARCH_DELAY_MS = 300;

export interface PartnerOrderDialogState {
    partner: Ref<PartnerRef | null>;
    term: Ref<string>;
    counterparties: Ref<PartnerCounterpartyItem[]>;
    total: Ref<number>;
    loading: Ref<boolean>;
    single: Ref<boolean>;
    counterparty: Ref<PartnerCounterpartyItem | null>;
    points: Ref<ActingTradingPoint[]>;
    tradingPointId: Ref<string>;
    failed: Ref<boolean>;
    search: () => void;
}

export function usePartnerOrderDialog(preset: PartnerRef | null): PartnerOrderDialogState {
    const partner = ref<PartnerRef | null>(preset);
    const term = ref('');
    const counterparties = ref<PartnerCounterpartyItem[]>([]);
    const total = ref(0);
    const single = ref(false);
    const counterparty = ref<PartnerCounterpartyItem | null>(null);
    const points = ref<ActingTradingPoint[]>([]);
    const tradingPointId = ref('');
    const failed = ref(false);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const list = useLatestRequest(
        async (partnerId: string, text: string) => ({
            text,
            page: await fetchPartnerCounterparties(
                partnerId,
                ORDER_COUNTERPARTIES_TAKE,
                0,
                text || undefined,
                true,
            ),
        }),
        ({ text, page }) => {
            counterparties.value = page.items;
            total.value = page.totalItems;
            if (!text && page.totalItems === 1) {
                single.value = true;
                counterparty.value = page.items[0];
            }
        },
    );
    const pointList = useLatestRequest(fetchActingTradingPoints, result => {
        points.value = result;
    });

    function guard(run: Promise<void>): void {
        failed.value = false;
        run.catch(e => {
            failed.value = true;
            console.warn('[partners] could not load the order choices:', e);
        });
    }

    function load(): void {
        if (partner.value) guard(list.run(partner.value.id, term.value.trim()));
    }

    function search(): void {
        clearTimeout(timer);
        timer = setTimeout(load, SEARCH_DELAY_MS);
    }

    watch(
        partner,
        () => {
            clearTimeout(timer);
            list.cancel();
            term.value = '';
            counterparties.value = [];
            total.value = 0;
            single.value = false;
            counterparty.value = null;
            load();
        },
        { immediate: true },
    );

    watch(counterparty, chosen => {
        pointList.cancel();
        points.value = [];
        tradingPointId.value = '';
        if (chosen) guard(pointList.run(chosen.counterpartyId));
    });

    return {
        partner,
        term,
        counterparties,
        total,
        loading: list.loading,
        single,
        counterparty,
        points,
        tradingPointId,
        failed,
        search,
    };
}

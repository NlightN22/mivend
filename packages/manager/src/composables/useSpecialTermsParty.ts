import { ref } from 'vue';
import type { CounterpartyOption } from '../api/discounts';
import { fetchPartner, fetchPartnerCounterparties } from '../api/partners';
import { fetchCounterpartyParty, type PartyOption } from '../api/specialTermsParties';

const PAGE = 100;
const ALL_UP_TO = 200;

// The partner of the form: chosen by hand, or taken from a link, a draft or a renewal.
export function useSpecialTermsParty(
    form: { partnerId: string; counterpartyIds: string[] },
    remember: (options: CounterpartyOption[]) => void,
) {
    const partner = ref<PartyOption | null>(null);
    const total = ref<number | null>(null);

    function set(next: PartyOption | null): void {
        partner.value = next;
        form.partnerId = next?.value ?? '';
    }

    async function counterpartiesOf(partnerId: string, limit: number) {
        const found: CounterpartyOption[] = [];
        let total = 1;
        while (found.length < Math.min(total, limit)) {
            const page = await fetchPartnerCounterparties(
                partnerId,
                PAGE,
                found.length,
                undefined,
                true,
            );
            if (!page.items.length) break;
            total = page.totalItems;
            found.push(...page.items.map(c => ({ value: c.counterpartyId, label: c.name })));
        }
        remember(found);
        return { found, total };
    }

    // A new choice starts over; the only counterparty of a partner is picked for the author.
    async function choose(next: PartyOption | null): Promise<void> {
        set(next);
        form.counterpartyIds = [];
        total.value = null;
        if (!next) return;
        const read = await counterpartiesOf(next.value, ALL_UP_TO + 1);
        if (form.partnerId !== next.value) return;
        total.value = read.total;
        if (read.total <= ALL_UP_TO) form.counterpartyIds = read.found.map(c => c.value);
    }

    async function selectAll(): Promise<void> {
        if (!partner.value || total.value === null || total.value > ALL_UP_TO) return;
        const { found } = await counterpartiesOf(partner.value.value, ALL_UP_TO);
        form.counterpartyIds = found.map(c => c.value);
    }

    // Several partners (terms filed before the partner was required) leave the choice to the author.
    async function restore(partnerIds: string[] | null | undefined): Promise<void> {
        if (partnerIds?.length !== 1) return;
        const found = await fetchPartner(partnerIds[0]);
        if (!found) return;
        set({ value: found.id, label: found.name });
        total.value = (
            await fetchPartnerCounterparties(found.id, 1, 0, undefined, true)
        ).totalItems;
    }

    async function fromCounterparty(counterpartyId: string): Promise<void> {
        set((await fetchCounterpartyParty(counterpartyId)).partner);
    }

    // A link from a partner follows the same rule as a choice by hand.
    async function fromPartner(partnerId: string): Promise<void> {
        await restore([partnerId]);
        await choose(partner.value);
    }

    return { partner, total, choose, selectAll, restore, fromCounterparty, fromPartner };
}

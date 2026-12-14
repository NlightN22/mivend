import { ref } from 'vue';
import type { CounterpartyOption } from '../api/discounts';
import { fetchPartner, fetchPartnerCounterparties } from '../api/partners';
import { fetchCounterpartyParty, type PartyOption } from '../api/specialTermsParties';
import type { SpecialTermsFormState } from '../components/special-terms/specialTermsForm';

// One page of the partner's list and the most counterparties one grant takes.
const PAGE = 100;
const MAX_COUNTERPARTIES = 500;

// The partner of the terms: chosen by hand, or taken from a link, a draft or a renewal.
export function useSpecialTermsParty(
    form: SpecialTermsFormState,
    remember: (options: CounterpartyOption[]) => void,
) {
    const partner = ref<PartyOption | null>(null);

    function set(next: PartyOption | null): void {
        partner.value = next;
        form.partnerId = next?.value ?? '';
    }

    async function counterpartiesOf(partnerId: string, limit: number) {
        const found: CounterpartyOption[] = [];
        let total = 1;
        while (found.length < Math.min(total, limit)) {
            const page = await fetchPartnerCounterparties(partnerId, PAGE, found.length);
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
        if (!next) return;
        const { found, total } = await counterpartiesOf(next.value, 1);
        if (total === 1 && found.length === 1 && form.partnerId === next.value) {
            form.counterpartyIds = [found[0].value];
        }
    }

    // Several partners (terms filed before the partner was required) leave the choice to the author.
    async function restore(partnerIds: string[] | null | undefined): Promise<void> {
        if (partnerIds?.length !== 1) return;
        const found = await fetchPartner(partnerIds[0]);
        if (found) set({ value: found.id, label: found.name });
    }

    async function fromCounterparty(counterpartyId: string): Promise<void> {
        set((await fetchCounterpartyParty(counterpartyId)).partner);
    }

    // The link from a partner names all of its counterparties.
    async function fromPartner(partnerId: string): Promise<void> {
        await restore([partnerId]);
        if (!form.partnerId) return;
        const { found } = await counterpartiesOf(partnerId, MAX_COUNTERPARTIES);
        form.counterpartyIds = found.map(c => c.value);
    }

    return { partner, choose, restore, fromCounterparty, fromPartner };
}

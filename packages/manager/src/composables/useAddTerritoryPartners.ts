import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
import { fetchPartners, type PartnerListItem } from '../api/partnersList';
import { addTerritoryPartners } from '../api/territories';
import { serverMessage } from '../api/territoryProductRules';
import { i18n } from '../i18n';
import { heldTerritoryName } from './territoryErrors';

const SEARCH_DELAY_MS = 300;
const CANDIDATE_TAKE = 20;

export interface AddTerritoryPartnersState {
    term: Ref<string>;
    results: Ref<PartnerListItem[]>;
    loading: Ref<boolean>;
    picked: Ref<Map<string, string>>;
    saving: Ref<boolean>;
    saveFailed: Ref<boolean>;
    saveMessage: Ref<string>;
    toggle: (partner: PartnerListItem) => void;
    submit: () => Promise<boolean>;
}

// Candidates are the active partners the caller may list, found by name, number or a counterparty tax number.
export function useAddTerritoryPartners(territoryId: Ref<string>): AddTerritoryPartnersState {
    const term = ref('');
    const results = ref<PartnerListItem[]>([]);
    const picked = ref(new Map<string, string>());
    const saving = ref(false);
    const saveFailed = ref(false);
    const saveMessage = ref('');

    const { loading, run, cancel } = useLatestRequest(
        async () => {
            const text = term.value.trim();
            return (
                await fetchPartners({
                    take: CANDIDATE_TAKE,
                    filter: {
                        _and: [
                            { status: { eq: 'active' } },
                            {
                                _or: [
                                    { name: { contains: text } },
                                    { number: { contains: text } },
                                    { inn: { contains: text } },
                                ],
                            },
                        ],
                    },
                })
            ).items;
        },
        items => {
            results.value = items;
        },
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(term, () => {
        clearTimeout(timer);
        if (term.value.trim() === '') {
            cancel();
            results.value = [];
            return;
        }
        timer = setTimeout(() => void run(), SEARCH_DELAY_MS);
    });
    onBeforeUnmount(() => clearTimeout(timer));

    function toggle(partner: PartnerListItem): void {
        const next = new Map(picked.value);
        if (!next.delete(partner.id)) next.set(partner.id, partner.name);
        picked.value = next;
    }

    async function submit(): Promise<boolean> {
        saveFailed.value = false;
        saveMessage.value = '';
        if (picked.value.size === 0) return false;
        saving.value = true;
        try {
            await addTerritoryPartners(territoryId.value, [...picked.value.keys()]);
            return true;
        } catch (e) {
            console.warn('[territories] could not add the partners:', e);
            saveFailed.value = true;
            const held = heldTerritoryName(e);
            saveMessage.value =
                held === null
                    ? serverMessage(e)
                    : i18n.global.t('territories.errors.partnerHasPrimary', { territory: held });
            return false;
        } finally {
            saving.value = false;
        }
    }

    return { term, results, loading, picked, saving, saveFailed, saveMessage, toggle, submit };
}

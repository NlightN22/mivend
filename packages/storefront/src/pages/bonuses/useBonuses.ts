import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    RebateAgreementsForMeDocument,
    RebateProgressForMeDocument,
    RebateSettlementsForMeDocument,
    type RebateAgreementsForMeQuery,
    type RebateProgressForMeQuery,
    type RebateSettlementsForMeQuery,
} from '../../api/generated/graphql';

export type BonusAgreement = RebateAgreementsForMeQuery['rebateAgreementsForMe'][number];
export type BonusProgress = NonNullable<RebateProgressForMeQuery['rebateProgressForMe']>;
export type BonusSettlement = RebateSettlementsForMeQuery['rebateSettlementsForMe'][number];

export interface BonusCard {
    agreement: BonusAgreement;
    progress: BonusProgress | null;
    settlements: BonusSettlement[];
}

const SETTLEMENTS_TAKE = 12;

async function cardOf(agreement: BonusAgreement): Promise<BonusCard> {
    const agreementUuid = agreement.uuid;
    const [progress, settlements] = await Promise.all([
        shopApi(RebateProgressForMeDocument, { agreementUuid }),
        shopApi(RebateSettlementsForMeDocument, { agreementUuid, take: SETTLEMENTS_TAKE }),
    ]);
    return {
        agreement,
        progress: progress.rebateProgressForMe ?? null,
        settlements: settlements.rebateSettlementsForMe,
    };
}

export function useBonuses(): {
    cards: Ref<BonusCard[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
} {
    const cards = ref<BonusCard[]>([]);
    const loading = ref(true);
    const failed = ref(false);

    async function load(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const { rebateAgreementsForMe } = await shopApi(RebateAgreementsForMeDocument, {});
            cards.value = await Promise.all(rebateAgreementsForMe.map(cardOf));
        } catch (e) {
            console.error('[useBonuses]', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    return { cards, loading, failed, load };
}

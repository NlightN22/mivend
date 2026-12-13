import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    MyCommercialTermsDocument,
    type MyCommercialTermsQuery,
} from '../../api/generated/graphql';

export type CommercialTerm = MyCommercialTermsQuery['myCommercialTerms']['items'][number];

export function useCommercialTerms(): {
    terms: Ref<CommercialTerm[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    load: (skip: number, take: number) => Promise<void>;
} {
    const terms = ref<CommercialTerm[]>([]);
    const totalItems = ref(0);
    const loading = ref(false);
    const failed = ref(false);

    async function load(skip: number, take: number): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            const { myCommercialTerms } = await shopApi(MyCommercialTermsDocument, {
                options: { skip, take },
            });
            terms.value = myCommercialTerms.items;
            totalItems.value = myCommercialTerms.totalItems;
        } catch (e) {
            console.error('[useCommercialTerms]', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }

    return { terms, totalItems, loading, failed, load };
}

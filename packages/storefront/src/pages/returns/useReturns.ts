import { ref, type Ref } from 'vue';
import { i18n } from '../../i18n';
import { formatDate, formatMoney } from '../../i18n/format';
import { shopApi } from '../../api/client';
import { MyReturnsDocument, type MyReturnsQuery } from '../../api/generated/graphql';
import type { DocData } from '../documents/DocumentRow.vue';

export type ReturnSummary = MyReturnsQuery['myReturns']['items'][number];

export interface MyReturnsOptions {
    take: number;
    skip: number;
}

export function toDocData(item: ReturnSummary): DocData {
    const { t } = i18n.global;
    return {
        icon: '↩',
        iconVariant: 'green',
        name: `${t('documents.type.return')} ${item.number}`,
        meta: item.orderCode
            ? t('documents.row.orderRef', { id: item.orderCode })
            : t('documents.type.return'),
        date: item.issueDate
            ? formatDate(item.issueDate, { day: '2-digit', month: '2-digit', year: 'numeric' })
            : '—',
        amount:
            item.amount != null ? formatMoney(item.amount / 100, item.currencyCode ?? null) : '—',
        statusLabel: t('returns.status.posted'),
        statusVariant: 'green',
        actions: [],
        downloadUrl: null,
    };
}

export function useReturns(): {
    returns: Ref<ReturnSummary[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    error: Ref<unknown>;
    load: (options: MyReturnsOptions) => Promise<void>;
} {
    const returns = ref<ReturnSummary[]>([]);
    const totalItems = ref(0);
    const loading = ref(false);
    const error = ref<unknown>(null);

    async function load(options: MyReturnsOptions): Promise<void> {
        loading.value = true;
        error.value = null;
        try {
            const result = await shopApi(MyReturnsDocument, { options });
            returns.value = result.myReturns.items;
            totalItems.value = result.myReturns.totalItems;
        } catch (e) {
            error.value = e;
            console.error('[useReturns]', e);
        } finally {
            loading.value = false;
        }
    }

    return { returns, totalItems, loading, error, load };
}

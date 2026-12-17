import { computed, onMounted, ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';
import { resolveDateRangePreset } from '@mivend/ui-kit/src/components/MvColumnFilter/dateRangePresets';
import type { OrderAnalyticsState } from '../api/orderAnalytics';
import { conditionsToEntityFilters, conditionsToGroupFilters } from '../api/orderAnalyticsFilter';
import { isValidPeriod } from '../api/orderAnalyticsPeriod';
import {
    conditionsToPartnerFilters,
    DISCOUNT_FILTER_KEYS,
    DISCOUNT_GROUP_KEYS,
    fetchDiscountBonus,
    type DiscountBonusDimension,
    type DiscountBonusFigures,
    type DiscountBonusRow,
    type DiscountsState,
} from '../api/discountBonus';
import { discountUrlColumns } from '../components/analytics/discountBonusColumns';
import { useAnalyticsUrlFilters } from './useAnalyticsUrlFilters';

export interface DiscountBonusFilters {
    [key: string]: string;
    from: string;
    to: string;
    dimension: DiscountBonusDimension;
}

export interface UseDiscountBonusReport {
    filters: Ref<DiscountBonusFilters>;
    conditions: Ref<FilterCondition[]>;
    rows: Ref<DiscountBonusRow[]>;
    total: Ref<DiscountBonusFigures | null>;
    state: Ref<OrderAnalyticsState>;
    discountsState: Ref<DiscountsState>;
    limited: Ref<boolean>;
    otherCurrencyRows: Ref<number>;
    discountLinesUnknown: Ref<number>;
    timedOut: Ref<boolean>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    periodValid: Ref<boolean>;
    reload: () => Promise<void>;
}

export function useDiscountBonusReport(urlPrefix = ''): UseDiscountBonusReport {
    const { from, to } = resolveDateRangePreset('last30');
    const filters = ref<DiscountBonusFilters>({ from, to, dimension: 'BRAND' });
    const conditions = ref<FilterCondition[]>([]);
    const rows = ref<DiscountBonusRow[]>([]);
    const total = ref<DiscountBonusFigures | null>(null);
    const state = ref<OrderAnalyticsState>('OK');
    const discountsState = ref<DiscountsState>('NOT_CONFIGURED');
    const limited = ref(false);
    const otherCurrencyRows = ref(0);
    const discountLinesUnknown = ref(0);
    const timedOut = ref(false);
    const failed = ref(false);
    useAnalyticsUrlFilters({
        filters,
        conditions,
        mainManagerOnly: ref(false),
        columns: discountUrlColumns(),
        prefix: urlPrefix,
    });

    const periodValid = computed(() => isValidPeriod(filters.value));
    const { loading, run } = useLatestRequest(
        () =>
            fetchDiscountBonus(filters.value, {
                entityFilters: conditionsToEntityFilters(conditions.value, DISCOUNT_FILTER_KEYS),
                groupFilters: conditionsToGroupFilters(conditions.value, DISCOUNT_GROUP_KEYS),
                partnerFilters: conditionsToPartnerFilters(conditions.value),
            }),
        result => {
            rows.value = result.rows;
            total.value = result.total;
            state.value = result.state;
            discountsState.value = result.discountsState;
            limited.value = result.limitedToVisibleCustomers;
            otherCurrencyRows.value = result.otherCurrencyRows;
            discountLinesUnknown.value = result.discountLinesUnknown;
            timedOut.value = result.timedOut;
            failed.value = false;
        },
    );

    async function reload(): Promise<void> {
        if (!periodValid.value) return;
        try {
            await run();
        } catch {
            failed.value = true;
            rows.value = [];
            total.value = null;
        }
    }

    watch([filters, conditions], () => void reload(), { deep: true });
    onMounted(() => void reload());

    return {
        filters,
        conditions,
        rows,
        total,
        state,
        discountsState,
        limited,
        otherCurrencyRows,
        discountLinesUnknown,
        timedOut,
        loading,
        failed,
        periodValid,
        reload,
    };
}

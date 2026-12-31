<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { MvFilterChips, MvNotice, type FilterChip } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { DISCOUNTS_SOURCES, useDiscountsSource } from '../../composables/useDiscountsSource';
import DiscountsList from './DiscountsList.vue';
import ErpDiscountsList from './ErpDiscountsList.vue';
import FlatDiscountReport from './FlatDiscountReport.vue';
import { SPECIAL_TERMS_NEW_ROUTE_NAME } from '../../utils/partnerTermsLinks';
import type { DiscountRow } from './discountsRows';

// The ERP discounts and the portal requests behind one switch; a set counterpartyId fixes both to that customer.
const props = withDefaults(defineProps<{ counterpartyId?: string; urlPrefix?: string }>(), {
    counterpartyId: '',
    urlPrefix: '',
});

const source = useDiscountsSource(props.urlPrefix);
const router = useRouter();
// The flat-discount report is made of client names, so it is offered on the full discounts page only, and
// disabled with the missing right named for a user without the client-names right (as on the server).
const flatGate = usePermissionGate('ReadCounterparty', 'ReadCustomer');
const sources = computed<FilterChip[]>(() =>
    DISCOUNTS_SOURCES.filter(s => s.key !== 'flat' || !props.counterpartyId).map(s => ({
        ...s,
        disabled: s.key === 'flat' && !flatGate.allowed.value,
        reason: s.key === 'flat' ? flatGate.reason.value : undefined,
    })),
);
const flatBlocked = computed(() => !props.counterpartyId && !flatGate.allowed.value);
const showFlat = computed(
    () => source.value === 'flat' && !props.counterpartyId && flatGate.allowed.value,
);

function create(): void {
    const query = props.counterpartyId ? { counterparty: props.counterpartyId } : {};
    void router.push({ name: SPECIAL_TERMS_NEW_ROUTE_NAME, query });
}
function renew(row: DiscountRow): void {
    void router.push({ name: SPECIAL_TERMS_NEW_ROUTE_NAME, query: { renew: row.id } });
}
</script>

<template>
    <div class="discounts-workspace">
        <MvFilterChips
            :chips="sources"
            :active="showFlat || source !== 'flat' ? source : 'erp'"
            @select="source = $event as typeof source"
        />

        <MvNotice v-if="flatBlocked" data-testid="flat-reason">{{
            flatGate.reason.value
        }}</MvNotice>

        <DiscountsList
            v-if="source === 'requests'"
            :counterparty-id="props.counterpartyId"
            :url-prefix="props.urlPrefix"
            @new="create"
            @renew="renew"
        />
        <FlatDiscountReport v-else-if="showFlat" :url-prefix="props.urlPrefix" />
        <ErpDiscountsList
            v-else
            :counterparty-id="props.counterpartyId"
            :url-prefix="props.urlPrefix"
        />
    </div>
</template>

<style scoped>
.discounts-workspace {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
</style>

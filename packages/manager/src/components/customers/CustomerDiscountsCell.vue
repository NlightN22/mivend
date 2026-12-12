<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import type { CustomerRow } from './customersRows';

defineProps<{ row: CustomerRow }>();

const { t } = useI18n();
</script>

<template>
    <RouterLink
        v-if="row.discounts"
        class="mv-cell-link"
        :to="{ path: '/discounts', query: { search: row.shortName } }"
    >
        <MvStatusBadge variant="info">{{
            t('customers.list.activeDiscounts', { count: row.discounts })
        }}</MvStatusBadge>
    </RouterLink>
    <template v-else>—</template>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import type { CardPartner } from '../../utils/counterpartyCard';
import { counterpartyCrumbs } from '../../utils/counterpartyCrumbs';
import { counterpartyListPath } from '../../utils/counterpartyRegistry';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{
    partner: CardPartner | null;
    counterpartyId: string;
    name: string;
    // Set to link the last crumb to that tab of the card; without it the crumb is the current page.
    tab?: string;
}>();
const { t } = useI18n();
const auth = useAuthStore();
const items = computed(() =>
    counterpartyCrumbs(
        t,
        props.partner,
        { id: props.counterpartyId, name: props.name },
        props.tab,
        counterpartyListPath(p => auth.hasPermission(p)),
    ),
);
</script>

<template>
    <nav class="counterparty-crumbs" data-testid="counterparty-crumbs">
        <template v-for="(item, i) in items" :key="i">
            <template v-if="i"> / </template>
            <RouterLink v-if="item.to" :to="item.to">{{ item.label }}</RouterLink>
            <span v-else>{{ item.label }}</span>
        </template>
    </nav>
</template>

<style scoped>
.counterparty-crumbs {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    overflow-wrap: anywhere;
}

.counterparty-crumbs a {
    color: inherit;
    text-decoration: none;
}
</style>

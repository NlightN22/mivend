<script setup lang="ts">
import { RouterLink } from 'vue-router';

// The partner leads; the counterparty stays beside it, and alone when no partner is visible.
defineProps<{
    partner?: { id: string; number: string; name: string } | null;
    counterpartyId?: string | null;
    counterpartyName: string;
    inline?: boolean;
}>();
</script>

<template>
    <span class="territory-client" :class="{ 'territory-client--inline': inline }">
        <RouterLink
            v-if="partner"
            class="territory-client__main"
            :to="`/partners/${partner.id}`"
            @click.stop
            >{{ partner.name }}</RouterLink
        >
        <RouterLink
            v-if="counterpartyId"
            :class="partner ? 'territory-client__sub' : 'territory-client__main'"
            :to="`/customers/${counterpartyId}`"
            @click.stop
            >{{ counterpartyName }}</RouterLink
        >
        <span v-else :class="partner ? 'territory-client__sub' : ''">{{ counterpartyName }}</span>
    </span>
</template>

<style scoped>
.territory-client {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
}

.territory-client--inline {
    display: inline-flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 0 8px;
}

.territory-client__main,
.territory-client__sub {
    color: var(--el-text-color-primary);
    text-decoration: none;
}

.territory-client__main {
    font-weight: 600;
}

.territory-client__sub {
    color: var(--app-text-grey);
    font-size: 13px;
}

.territory-client__main:hover,
.territory-client__main:focus-visible,
a.territory-client__sub:hover,
a.territory-client__sub:focus-visible {
    text-decoration: underline;
}
</style>

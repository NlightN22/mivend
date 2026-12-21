<script setup lang="ts">
import MvStatusBadge from '../MvStatusBadge/MvStatusBadge.vue';

withDefaults(defineProps<{ badge: string; placeholder?: string }>(), { placeholder: '—' });
</script>

<template>
    <span class="mv-in-development">
        <span v-if="placeholder" class="mv-in-development__value" aria-hidden="true">{{
            placeholder
        }}</span>
        <MvStatusBadge variant="neutral">{{ badge }}</MvStatusBadge>
    </span>
</template>

<style scoped>
.mv-in-development {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
}

.mv-in-development__value {
    color: var(--app-nav-label);
    font-weight: 400;
}
</style>

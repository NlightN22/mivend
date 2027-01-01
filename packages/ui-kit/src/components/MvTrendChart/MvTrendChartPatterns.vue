<script setup lang="ts">
defineProps<{ patterns: Array<{ id: string; hatch: number; color: string }> }>();
</script>

<template>
    <defs>
        <pattern
            v-for="p in patterns"
            :key="p.id"
            :id="p.id"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
        >
            <rect width="6" height="6" :fill="p.color" />
            <path v-if="p.hatch === 0" d="M-1 1 L1 -1 M0 6 L6 0 M5 7 L7 5" class="hatch" />
            <path v-else-if="p.hatch === 1" d="M3 0 V6" class="hatch" />
            <circle v-else-if="p.hatch === 2" cx="3" cy="3" r="1.2" class="hatch-dot" />
            <path v-else d="M0 3 H6" class="hatch" />
        </pattern>
    </defs>
</template>

<style scoped>
.hatch {
    fill: none;
    stroke: var(--app-surface);
    stroke-width: 1.4;
}
.hatch-dot {
    fill: var(--app-surface);
}
</style>

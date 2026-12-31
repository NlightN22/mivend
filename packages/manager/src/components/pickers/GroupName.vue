<script setup lang="ts">
defineProps<{ name: string; path?: string; depth?: number }>();
</script>

<template>
    <span class="group-name" :style="{ paddingInlineStart: `${(depth ?? 0) * 16}px` }">
        <span>{{ name }}</span>
        <span v-if="path" class="group-name__path">{{ path }}</span>
    </span>
</template>

<style scoped>
.group-name {
    display: inline-flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.group-name__path {
    color: var(--app-text-grey);
    font-size: 12px;
}
</style>

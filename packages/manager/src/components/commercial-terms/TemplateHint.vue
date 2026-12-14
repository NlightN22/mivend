<script setup lang="ts">
defineProps<{ text: string }>();
</script>

<template>
    <p v-if="text" class="template-hint">{{ text }}</p>
</template>

<style scoped>
.template-hint {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>

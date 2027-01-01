<script setup lang="ts">
export interface LegendItem {
    key: string;
    label: string;
    color: string;
}

defineProps<{ items: LegendItem[] }>();
</script>

<template>
    <ul class="mv-area-legend">
        <li v-for="item in items" :key="item.key">
            <span class="mv-area-legend__dot" :style="{ backgroundColor: item.color }" />
            {{ item.label }}
        </li>
    </ul>
</template>

<style scoped>
.mv-area-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 20px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    color: var(--app-text-body2);
    font-size: 13px;
}
.mv-area-legend__dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 8px;
    border-radius: 50%;
    vertical-align: middle;
}
</style>

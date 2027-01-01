<script setup lang="ts">
defineProps<{
    label: string;
    categories: string[];
    columns: Array<{ key: string; label: string; values: Array<number | null> }>;
    formatValue: (value: number) => string;
}>();
</script>

<template>
    <div class="mv-trend-chart__sr">
        <table>
            <caption>
                {{
                    label
                }}
            </caption>
            <thead>
                <tr>
                    <td />
                    <th v-for="c in columns" :key="c.key">{{ c.label }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="(category, i) in categories" :key="category + i">
                    <th>{{ category }}</th>
                    <td v-for="c in columns" :key="c.key">
                        {{ c.values[i] == null ? '' : formatValue(c.values[i] as number) }}
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<style scoped>
/* The wrapper is a block box, so overflow clips the table and its caption; a clipped table alone leaks its caption. */
.mv-trend-chart__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>

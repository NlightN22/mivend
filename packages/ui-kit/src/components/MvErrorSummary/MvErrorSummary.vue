<script setup lang="ts">
import { focusFormField } from '../../utils/focusFormField';
import MvNotice from '../MvNotice/MvNotice.vue';

export interface ErrorSummaryItem {
    // The id of the field the line links to; a line without one is plain text.
    id?: string;
    text: string;
}

withDefaults(
    defineProps<{ title: string; items?: ErrorSummaryItem[]; variant?: 'error' | 'warning' }>(),
    { items: () => [], variant: 'error' },
);
</script>

<template>
    <MvNotice :variant="variant" class="mv-error-summary" role="alert">
        <p class="mv-error-summary__title">{{ title }}</p>
        <ul v-if="items.length" class="mv-error-summary__list">
            <li v-for="(item, i) in items" :key="i">
                <a
                    v-if="item.id"
                    class="mv-error-summary__link"
                    :href="`#${item.id}`"
                    @click.prevent="focusFormField(item.id)"
                    >{{ item.text }}</a
                >
                <span v-else>{{ item.text }}</span>
            </li>
        </ul>
    </MvNotice>
</template>

<style scoped>
.mv-error-summary__title {
    margin: 0;
    font-weight: 700;
}

.mv-error-summary__list {
    margin: 6px 0 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
}

.mv-error-summary__link {
    color: inherit;
    text-decoration: underline;
}
</style>

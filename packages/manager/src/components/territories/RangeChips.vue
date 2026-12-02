<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const props = withDefaults(
    defineProps<{ items: Array<{ id: string; label: string }>; limit?: number }>(),
    {
        limit: 8,
    },
);
const emit = defineEmits<{ remove: [id: string] }>();
const { t } = useI18n();
const expanded = ref(false);
const shown = computed(() => (expanded.value ? props.items : props.items.slice(0, props.limit)));
const hidden = computed(() => props.items.length - shown.value.length);
</script>

<template>
    <ul v-if="items.length" class="range-chips">
        <li v-for="item in shown" :key="item.id" class="range-chips__chip" :title="item.label">
            <span class="range-chips__label">{{ item.label }}</span>
            <button
                type="button"
                class="range-chips__remove"
                :aria-label="t('territoryProduct.range.removeValue', { name: item.label })"
                @click="emit('remove', item.id)"
            >
                ×
            </button>
        </li>
        <li v-if="hidden > 0 || expanded">
            <button type="button" class="range-chips__more" @click="expanded = !expanded">
                {{
                    expanded
                        ? t('territoryProduct.range.showLess')
                        : t('territoryProduct.range.showMore', { n: hidden })
                }}
            </button>
        </li>
    </ul>
</template>

<style scoped>
.range-chips {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
}

.range-chips__chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    padding: 3px 4px 3px 10px;
    border-radius: 999px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
    font-size: 13px;
}

.range-chips__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.range-chips__remove,
.range-chips__more {
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--app-text-grey);
    font: inherit;
}

.range-chips__remove {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    line-height: 1;
}

.range-chips__remove:hover {
    background: var(--app-row-hover);
}

.range-chips__more {
    padding: 3px 6px;
    font-size: 13px;
    text-decoration: underline;
}
</style>

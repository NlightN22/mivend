<script setup lang="ts">
import { IconAlertTriangleFilled } from '@tabler/icons-vue';
import { MvTooltip } from '@mivend/ui-kit';
</script>

<template>
    <MvTooltip placement="top" trigger="hover">
        <template #trigger>
            <button
                type="button"
                class="short-of-stock"
                data-test="short-of-stock"
                :aria-label="$t('cart.shortOfStock')"
            >
                <IconAlertTriangleFilled :size="18" aria-hidden="true" />
            </button>
        </template>
        {{ $t('cart.shortOfStock') }}
    </MvTooltip>
</template>

<style scoped>
.short-of-stock {
    display: inline-flex;
    padding: 2px;
    border: 0;
    background: none;
    color: var(--app-warn-fg);
    cursor: help;
    vertical-align: middle;
}
</style>

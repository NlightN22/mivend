<script setup lang="ts">
import { ref } from 'vue';
import { IconInfoCircle } from '@tabler/icons-vue';
import MvPopover from '../MvPopover/MvPopover.vue';

defineProps<{ label: string; title: string; text: string }>();
const open = ref(false);
</script>

<template>
    <span class="mv-help-hint">
        <MvPopover v-model:open="open" :width="300" placement="bottom-start">
            <template #trigger>
                <button
                    type="button"
                    class="mv-help-hint__button"
                    data-testid="help-hint-button"
                    :aria-label="label"
                >
                    <IconInfoCircle :size="16" aria-hidden="true" />
                </button>
            </template>
            <div class="mv-help-hint__panel" data-testid="help-hint-panel">
                <div class="mv-help-hint__title">{{ title }}</div>
                <p class="mv-help-hint__text">{{ text }}</p>
                <slot />
            </div>
        </MvPopover>
    </span>
</template>

<style scoped>
.mv-help-hint {
    display: inline-flex;
    vertical-align: middle;
}

.mv-help-hint__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--app-text-grey);
    cursor: pointer;
}

.mv-help-hint__button:hover,
.mv-help-hint__button:focus-visible {
    color: var(--app-nav-accent);
}

.mv-help-hint__title {
    font-weight: 700;
    color: var(--app-text-body);
}

.mv-help-hint__text {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>

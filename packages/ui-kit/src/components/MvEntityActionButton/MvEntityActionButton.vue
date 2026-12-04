<script setup lang="ts">
import { computed } from 'vue';
import { IconArchive, IconBan, IconTrash, IconX } from '@tabler/icons-vue';
import MvButton, { type ButtonSize } from '../MvButton/MvButton.vue';

export type EntityAction = 'close' | 'delete' | 'remove' | 'revoke';

// One look per meaning everywhere; the caller only names the action and gives the translated text.
const props = withDefaults(
    defineProps<{
        action: EntityAction;
        label: string;
        size?: ButtonSize;
        disabled?: boolean;
        loading?: boolean;
    }>(),
    { size: 'md', disabled: false, loading: false },
);
defineEmits<{ click: [event: MouseEvent] }>();

const LOOK = {
    close: { variant: 'caution', icon: IconArchive },
    delete: { variant: 'destructive', icon: IconTrash },
    remove: { variant: 'destructive', icon: IconX },
    revoke: { variant: 'caution', icon: IconBan },
} as const;
const look = computed(() => LOOK[props.action]);
</script>

<template>
    <MvButton
        :variant="look.variant"
        :size="size"
        :disabled="disabled"
        :loading="loading"
        @click="$emit('click', $event)"
    >
        <component :is="look.icon" :size="size === 'sm' ? 14 : 16" stroke="2" aria-hidden="true" />
        {{ label }}
    </MvButton>
</template>

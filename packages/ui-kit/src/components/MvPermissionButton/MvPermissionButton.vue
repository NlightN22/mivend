<script setup lang="ts">
import { useId } from 'vue';
import MvButton from '../MvButton/MvButton.vue';
import { notify } from '../../composables/notify';

defineOptions({ inheritAttrs: false });

// A control gated by a right: always shown; without the right it is disabled, explains why in a tooltip and,
// on a tap (touch has no hover), in a toast. Never hidden, never a silent redirect (ADR-011).
const props = withDefaults(defineProps<{ allowed?: boolean; reason: string }>(), { allowed: true });

const reasonId = `mv-permission-reason-${useId()}`;

function explain(): void {
    notify(props.reason, 'warning', { ephemeral: true });
}
</script>

<template>
    <MvButton v-if="allowed" v-bind="$attrs"><slot /></MvButton>
    <span
        v-else
        class="mv-permission-button"
        role="button"
        tabindex="0"
        aria-disabled="true"
        :title="reason"
        :aria-describedby="reasonId"
        data-testid="permission-blocked"
        @click="explain"
        @keydown.enter.prevent="explain"
        @keydown.space.prevent="explain"
    >
        <MvButton v-bind="$attrs" disabled><slot /></MvButton>
        <span :id="reasonId" class="mv-permission-button__reason">{{ reason }}</span>
    </span>
</template>

<style scoped>
.mv-permission-button {
    display: inline-flex;
    cursor: not-allowed;
}

.mv-permission-button > :deep(*) {
    pointer-events: none;
}

.mv-permission-button__reason {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>

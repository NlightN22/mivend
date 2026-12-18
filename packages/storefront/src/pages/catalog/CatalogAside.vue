<script setup lang="ts">
import { ref } from 'vue';
import { useTwoWaySticky } from '../../composables/useTwoWaySticky';

const aside = ref<HTMLElement | null>(null);
const top = useTwoWaySticky(aside);
</script>

<template>
    <div ref="aside" class="catalog-aside" data-testid="catalog-aside" :style="{ top: `${top}px` }">
        <slot />
    </div>
</template>

<style scoped>
.catalog-aside {
    position: sticky;
}

@media (max-width: 960px) {
    .catalog-aside {
        display: none;
    }
}
</style>

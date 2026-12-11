<script setup lang="ts">
import { useSiteDefects } from '../../composables/useSiteDefects';
import SiteDefectsTable from './SiteDefectsTable.vue';

defineProps<{ administratorId: string }>();
const list = useSiteDefects();
</script>

<template>
    <SiteDefectsTable :list="list" :administrator-id="administratorId" />
</template>

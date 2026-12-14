<script setup lang="ts">
import { computed } from 'vue';
import type { PartnerRef } from '../../api/counterpartyParties';
import { partnerNameLinks } from '../../utils/partnerNames';
import PartnerNameLinks from './PartnerNameLinks.vue';

// The partner column of a list: links when they are known for the whole label, else the server's text.
const props = defineProps<{
    counterpartyIds: string[];
    partners: ReadonlyMap<string, PartnerRef>;
    label: string;
}>();
const links = computed(() => partnerNameLinks(props.counterpartyIds, props.partners, props.label));
</script>

<template>
    <PartnerNameLinks
        v-if="links"
        :items="links.map(p => ({ key: p.id, name: p.name, partner: p }))"
    />
    <span v-else :title="label">{{ label }}</span>
</template>

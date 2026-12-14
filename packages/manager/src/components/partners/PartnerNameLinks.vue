<script setup lang="ts">
import type { PartnerRef } from '../../api/counterpartyParties';
import PartnerNameLink from './PartnerNameLink.vue';

defineProps<{ items: Array<{ key: string; name: string; partner?: PartnerRef | null }> }>();
</script>

<template>
    <template v-for="(item, at) in items" :key="item.key">
        <template v-if="at">, </template>
        <PartnerNameLink :name="item.name" :partner="item.partner" />
    </template>
</template>

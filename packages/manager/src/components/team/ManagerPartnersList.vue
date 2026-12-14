<script setup lang="ts">
import { usePartnersList } from '../../composables/usePartnersList';
import { useAuthStore } from '../../stores/auth';
import PartnersTable from '../partners/PartnersTable.vue';

const props = defineProps<{ managerId: string }>();
const authStore = useAuthStore();
const list = usePartnersList({ responsibleId: props.managerId, urlPrefix: 'partners.' });
</script>

<template>
    <PartnersTable
        :list="list"
        :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        nested
    />
</template>

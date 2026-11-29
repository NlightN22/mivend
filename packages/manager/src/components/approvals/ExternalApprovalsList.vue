<script setup lang="ts">
import { useAuthStore } from '../../stores/auth';
import { useExternalApprovalsList } from '../../composables/useExternalApprovalsList';
import ExternalApprovalsTable from './ExternalApprovalsTable.vue';

const authStore = useAuthStore();
const list = useExternalApprovalsList();
</script>

<template>
    <ExternalApprovalsTable
        :list="list"
        :administrator-id="authStore.administrator?.id ?? 'anonymous'"
    />
</template>

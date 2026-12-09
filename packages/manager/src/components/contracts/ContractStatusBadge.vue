<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { statusVariant } from '../../api/contractRules';

defineProps<{ status: string }>();
const { t, te } = useI18n();
</script>

<template>
    <MvStatusBadge :variant="statusVariant(status)">{{
        te(`contracts.status.${status}`) ? t(`contracts.status.${status}`) : status
    }}</MvStatusBadge>
</template>

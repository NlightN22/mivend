<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { limitStatusVariant } from '../../../api/contractLimitRules';

defineProps<{ status: string }>();
const { t, te } = useI18n();
</script>

<template>
    <MvStatusBadge :variant="limitStatusVariant(status)">{{
        te(`contracts.limit.status.${status}`)
            ? t(`contracts.limit.status.${status}`)
            : t('contracts.limit.status.unknown')
    }}</MvStatusBadge>
</template>

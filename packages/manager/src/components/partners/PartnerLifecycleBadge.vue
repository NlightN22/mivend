<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';
import { lifecycleStateKey, lifecycleVariant } from '../../api/partnerLifecycle';

defineProps<{ state: string }>();
const { t } = useI18n();
</script>

<template>
    <MvStatusBadge :variant="lifecycleVariant(state)">{{
        t(lifecycleStateKey(state))
    }}</MvStatusBadge>
</template>

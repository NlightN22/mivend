<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';

defineProps<{ lines: boolean; price: boolean }>();
const { t } = useI18n();
</script>

<template>
    <div v-if="!lines || !price" class="rights-note" data-testid="order-rights-note">
        <template v-if="!lines">
            <MvButton variant="secondary" size="sm" disabled>{{
                t('orderLines.lines.add')
            }}</MvButton>
            <span>{{ t('orderDetail.rights.lines') }}</span>
        </template>
        <span v-if="!price">{{ t('orderDetail.rights.price') }}</span>
    </div>
</template>

<style scoped>
.rights-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>

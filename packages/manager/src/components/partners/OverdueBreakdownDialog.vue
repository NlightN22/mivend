<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvModal } from '@mivend/ui-kit';
import OverdueBreakdownPanel from './OverdueBreakdownPanel.vue';

defineProps<{ counterparties: { id: string; name: string }[] }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
</script>

<template>
    <MvModal
        :title="t('overdueBreakdown.title')"
        :close-label="t('overdueBreakdown.close')"
        @close="emit('close')"
    >
        <p class="overdue-dialog__hint">{{ t('overdueBreakdown.hint') }}</p>
        <section v-for="c in counterparties" :key="c.id" class="overdue-dialog__cp">
            <h3 v-if="counterparties.length > 1" class="overdue-dialog__name">{{ c.name }}</h3>
            <OverdueBreakdownPanel :counterparty-id="c.id" />
        </section>
    </MvModal>
</template>

<style scoped>
.overdue-dialog__hint {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.overdue-dialog__cp {
    display: grid;
    gap: 8px;
    margin-bottom: 16px;
}

.overdue-dialog__name {
    margin: 0;
    font-size: 15px;
}
</style>

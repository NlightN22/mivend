<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvCheckbox } from '@mivend/ui-kit';

defineProps<{ note?: string }>();
const allowed = defineModel<boolean>({ required: true });
const { t } = useI18n();
</script>

<template>
    <div class="below-floor">
        <MvCheckbox
            v-model="allowed"
            :label="t('rebatePages.belowFloor.label')"
            data-testid="rebate-below-floor"
        />
        <p class="below-floor__hint">{{ t('rebatePages.belowFloor.hint') }}</p>
        <p v-if="note" class="below-floor__hint">{{ note }}</p>
    </div>
</template>

<style scoped>
.below-floor {
    display: grid;
    gap: 6px;
}

.below-floor__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

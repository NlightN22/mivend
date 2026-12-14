<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';

defineProps<{ disabled?: boolean }>();
const emit = defineEmits<{ discard: [] }>();
const { t } = useI18n();
</script>

<template>
    <MvNotice variant="warning" data-testid="form-draft-restored">
        <div class="form-draft-notice">
            <span>{{ t('rebatePages.draft.restored') }}</span>
            <MvButton
                native-type="button"
                variant="secondary"
                :disabled="disabled"
                @click="emit('discard')"
                >{{ t('rebatePages.draft.discard') }}</MvButton
            >
        </div>
    </MvNotice>
</template>

<style scoped>
.form-draft-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}
</style>

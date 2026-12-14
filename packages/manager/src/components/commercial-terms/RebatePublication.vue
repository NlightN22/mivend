<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { useRebatePartyAction } from '../../composables/useRebatePartyAction';

const props = defineProps<{
    published: boolean;
    canChange: boolean;
    save: (published: boolean) => Promise<boolean>;
}>();
const emit = defineEmits<{ changed: [published: boolean] }>();
const { t } = useI18n();
const { busy, failure, run } = useRebatePartyAction();

const toggle = (): Promise<void> =>
    run(async () => emit('changed', await props.save(!props.published)));
</script>

<template>
    <div class="rebate-publication" data-testid="rebate-publication">
        <span class="rebate-publication__state">{{
            t(`rebateParties.publication.${published ? 'published' : 'internal'}`)
        }}</span>
        <MvButton
            v-if="canChange"
            variant="secondary"
            native-type="button"
            :loading="busy"
            data-testid="rebate-publication-toggle"
            @click="toggle"
            >{{ t(`rebateParties.publication.${published ? 'unpublish' : 'publish'}`) }}</MvButton
        >
        <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
    </div>
</template>

<style scoped>
.rebate-publication {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
}

.rebate-publication__state {
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

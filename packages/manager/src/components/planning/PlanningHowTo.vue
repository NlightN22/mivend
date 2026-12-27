<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvHelpHint } from '@mivend/ui-kit';

const { t, tm } = useI18n();
const steps = (): string[] => tm('planningHowTo.steps') as string[];
</script>

<template>
    <MvHelpHint
        :label="t('planningHowTo.label')"
        :title="t('planningHowTo.title')"
        :text="t('planningHowTo.intro')"
    >
        <ol class="how-to" data-testid="planning-how-to">
            <li v-for="(step, index) in steps()" :key="index">{{ step }}</li>
        </ol>
        <p class="how-to__note">{{ t('planningHowTo.approved') }}</p>
    </MvHelpHint>
</template>

<style scoped>
.how-to {
    margin: 8px 0 0;
    padding-left: 18px;
    font-size: 13px;
}

.how-to__note {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>

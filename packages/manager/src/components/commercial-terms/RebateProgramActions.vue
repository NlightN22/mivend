<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { programActions, type ProgramTransitionKind } from '../../utils/rebateProgramView';

const props = defineProps<{ status: string }>();
const emit = defineEmits<{ move: [kind: ProgramTransitionKind] }>();
const { t } = useI18n();
const pending = ref<ProgramTransitionKind | null>(null);
const moves = computed(() => programActions(props.status));

function confirm(): void {
    if (pending.value) emit('move', pending.value);
    pending.value = null;
}
</script>

<template>
    <div v-if="moves.length" class="program-actions" data-testid="program-actions">
        <template v-if="!pending">
            <MvButton
                v-for="kind in moves"
                :key="kind"
                variant="secondary"
                native-type="button"
                :data-testid="`program-${kind}`"
                @click="pending = kind"
                >{{ t(`commercialTerms.programs.actions.${kind}`) }}</MvButton
            >
        </template>
        <template v-else>
            <div v-if="pending === 'submit'" class="program-actions__terms">
                <slot name="terms" />
            </div>
            <MvNotice variant="warning">{{
                t(`commercialTerms.programs.confirm.${pending}`)
            }}</MvNotice>
            <MvButton native-type="button" data-testid="program-confirm" @click="confirm">{{
                t('commercialTerms.programs.actions.confirm')
            }}</MvButton>
            <MvButton variant="secondary" native-type="button" @click="pending = null">{{
                t('commercialTerms.programs.actions.cancel')
            }}</MvButton>
        </template>
    </div>
</template>

<style scoped>
.program-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 12px 0;
}

.program-actions__terms {
    flex-basis: 100%;
}
</style>

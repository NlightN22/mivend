<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel } from '@mivend/ui-kit';
import { structureOperations } from '../../api/partnerCardTabs';
import type { StructureKind } from '../../api/partnerStructure';

const props = defineProps<{
    partner: { reviewReason: string | null };
    counterpartyCount: number;
}>();
const emit = defineEmits<{ open: [kind: StructureKind] }>();
const { t } = useI18n();
const operations = computed(() => structureOperations(props.partner, props.counterpartyCount));
</script>

<template>
    <MvPanel>
        <h2 class="partner-structure__title">{{ t('partners.structure.title') }}</h2>
        <div class="partner-structure__actions">
            <MvButton
                v-for="op in operations"
                :key="op.kind"
                variant="secondary"
                :disabled="op.disabled"
                @click="emit('open', op.kind)"
                >{{ t(`partners.structure.titles.${op.kind}`) }}</MvButton
            >
        </div>
    </MvPanel>
</template>

<style scoped>
.partner-structure__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-structure__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
</style>

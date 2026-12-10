<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel } from '@mivend/ui-kit';
import type { StructureKind } from '../../api/partnerStructure';
import PartnerStructureDialog from './PartnerStructureDialog.vue';
import PartnerStructureLog from './PartnerStructureLog.vue';

const props = defineProps<{
    partner: { id: string; name: string; reviewReason: string | null };
    counterpartyCount: number;
}>();
const emit = defineEmits<{ changed: [kind: StructureKind] }>();
const { t } = useI18n();
const open = ref<StructureKind | null>(null);
const logKey = ref(0);
const done = ref<StructureKind | null>(null);

function finished(kind: StructureKind): void {
    open.value = null;
    done.value = kind;
    logKey.value += 1;
    emit('changed', kind);
}
</script>

<template>
    <MvPanel>
        <h2 class="partner-structure__title">{{ t('partners.structure.title') }}</h2>
        <MvNotice v-if="done" variant="success">{{
            t(`partners.structure.done.${done}`)
        }}</MvNotice>
        <div class="partner-structure__actions">
            <MvButton
                variant="secondary"
                :disabled="counterpartyCount < 2"
                @click="open = 'move'"
                >{{ t('partners.structure.titles.move') }}</MvButton
            >
            <MvButton
                variant="secondary"
                :disabled="counterpartyCount < 2"
                @click="open = 'split'"
                >{{ t('partners.structure.titles.split') }}</MvButton
            >
            <MvButton variant="secondary" @click="open = 'merge'">{{
                t('partners.structure.titles.merge')
            }}</MvButton>
            <MvButton
                v-if="props.partner.reviewReason"
                variant="secondary"
                @click="open = 'resolve'"
                >{{ t('partners.structure.titles.resolve') }}</MvButton
            >
        </div>
        <PartnerStructureLog :key="logKey" :partner-id="props.partner.id" />
        <PartnerStructureDialog
            v-if="open"
            :kind="open"
            :partner="{ id: props.partner.id, name: props.partner.name }"
            @close="open = null"
            @done="finished"
        />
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
    margin: 12px 0 20px;
}
</style>

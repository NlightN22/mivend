<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import type { RangeSubject } from '../../api/rangeSubject';
import TerritoryRangeTab from '../territories/TerritoryRangeTab.vue';

const props = defineProps<{ setId: string; editable: boolean }>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const subject = computed<RangeSubject>(() => ({ kind: 'sliceSet', id: props.setId }));
</script>

<template>
    <MvPanel :title="t('salesKpis.rules.title')">
        <div class="slice-rules">
            <MvNotice variant="info">{{ t('salesKpis.rules.factScope') }}</MvNotice>
            <TerritoryRangeTab :subject="subject" :can-edit="editable" @saved="emit('saved')" />
        </div>
    </MvPanel>
</template>

<style scoped>
.slice-rules {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
</style>

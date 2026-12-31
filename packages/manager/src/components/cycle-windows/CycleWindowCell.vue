<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPermissionButton } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import type { CycleWindow } from '../../api/cycleWindows';
import { formatMonth } from '../../utils/salesMonths';
import CycleWindowDialog from './CycleWindowDialog.vue';

const props = defineProps<{
    territoryId: string;
    partnerId: string;
    partnerName: string;
    metric: string;
    planMonth: string;
    existing: CycleWindow | null;
    draft: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const gate = usePermissionGate('EditSalesPlans');
const open = ref(false);
const allowed = computed(() => gate.allowed.value && props.draft);
const reason = computed(() =>
    gate.allowed.value ? t('cycleWindows.needsDraft') : gate.reason.value,
);
const label = computed(() =>
    props.existing
        ? `${formatMonth(props.existing.startMonth)} - ${formatMonth(props.existing.endMonth)}`
        : t('cycleWindows.open'),
);
const scope = computed(() => ({
    territoryId: props.territoryId,
    partnerId: props.partnerId,
    metric: props.metric,
    planMonth: props.planMonth,
    existing: props.existing,
}));
function saved(): void {
    open.value = false;
    emit('saved');
}
</script>

<template>
    <MvPermissionButton
        :allowed="allowed || Boolean(existing)"
        :reason="reason"
        native-type="button"
        size="sm"
        variant="secondary"
        data-testid="cycle-window-open"
        @click="open = true"
        >{{ label }}</MvPermissionButton
    >
    <CycleWindowDialog
        v-if="open"
        :scope="scope"
        :partner-name="partnerName"
        :can-edit="allowed"
        :reason="reason"
        @close="open = false"
        @saved="saved"
    />
</template>

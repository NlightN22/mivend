<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import {
    lowerPartnerRisk,
    raisePartnerRisk,
    removePartnerBlock,
    riskErrorKey,
    riskLevelKey,
    setPartnerBlock,
    RISK_LEVELS,
    type RiskDialogMode,
    type RiskLevel,
} from '../../api/partnerRisk';

const props = defineProps<{
    mode: RiskDialogMode;
    partnerId: string;
    blockId?: string;
    current: RiskLevel;
    floor: RiskLevel;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const { t } = useI18n();

const options = computed(() => {
    const at = RISK_LEVELS.indexOf(props.current);
    const floor = RISK_LEVELS.indexOf(props.floor);
    return RISK_LEVELS.filter((_, i) =>
        props.mode === 'raise' ? i > at : i < at && i >= floor,
    ).map(level => ({ value: level, label: t(riskLevelKey(level)) }));
});
const level = ref<RiskLevel | ''>(options.value[0]?.value ?? '');
const until = ref('');
const reason = ref('');
const saving = ref(false);
const error = ref('');
const hasLevel = props.mode === 'raise' || props.mode === 'lower';

async function submit(): Promise<void> {
    saving.value = true;
    error.value = '';
    try {
        const text = reason.value.trim();
        if (props.mode === 'setBlock') await setPartnerBlock(props.partnerId, text);
        else if (props.mode === 'removeBlock') await removePartnerBlock(props.blockId ?? '', text);
        else if (level.value && props.mode === 'raise')
            await raisePartnerRisk({
                partnerId: props.partnerId,
                level: level.value,
                until: until.value || null,
                reason: text,
            });
        else if (level.value)
            await lowerPartnerRisk({
                partnerId: props.partnerId,
                level: level.value,
                reason: text,
            });
        emit('saved');
    } catch (e) {
        error.value = riskErrorKey(e);
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t(`partners.risk.dialog.${mode}.title`)"
        :close-label="t('partners.structure.close')"
        @close="emit('close')"
    >
        <form class="risk-dialog" novalidate @submit.prevent="submit">
            <MvFormField v-if="hasLevel" :label="t('partners.risk.dialog.level')">
                <MvSelect v-model="level" :options="options" />
            </MvFormField>
            <MvFormField v-if="mode === 'raise'" :label="t('partners.risk.dialog.until')">
                <MvDateField v-model="until" />
                <p class="risk-dialog__hint">{{ t('partners.risk.dialog.untilHint') }}</p>
            </MvFormField>
            <MvFormField :label="t('partners.risk.dialog.reason')">
                <MvInput v-model="reason" />
            </MvFormField>
            <MvNotice v-if="error" variant="warning">{{ t(error) }}</MvNotice>
            <div class="risk-dialog__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :disabled="!reason.trim() || (hasLevel && !level)"
                    :loading="saving"
                    >{{ t(`partners.risk.dialog.${mode}.submit`) }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.risk-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.risk-dialog__hint {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-body3);
}

.risk-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

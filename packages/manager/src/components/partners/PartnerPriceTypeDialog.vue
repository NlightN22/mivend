<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { partnerErrorKey } from '../../api/partners';
import { setPartnerPriceType } from '../../api/partnerPriceType';

const props = defineProps<{
    partnerId: string;
    currentId: string | null;
    options: Array<{ value: string; label: string }>;
}>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { t } = useI18n();
const picked = ref(props.currentId ?? '');
const reason = ref('');
const saving = ref(false);
const failure = ref('');
const choices = computed(() => [
    { value: '', label: t('partners.priceType.none') },
    ...props.options,
]);
const valid = computed(
    () => reason.value.trim() !== '' && picked.value !== (props.currentId ?? ''),
);

async function save(): Promise<void> {
    saving.value = true;
    failure.value = '';
    try {
        await setPartnerPriceType(props.partnerId, picked.value || null, reason.value);
        emit('changed');
    } catch (e) {
        console.warn('[partners] could not change the price type:', e);
        failure.value = partnerErrorKey(e, 'partners.priceType.errors.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t('partners.priceType.dialogTitle')"
        :close-label="t('partners.priceType.close')"
        @close="emit('close')"
    >
        <form class="price-type-dialog" novalidate @submit.prevent="valid && save()">
            <p>{{ t('partners.priceType.dialogHint') }}</p>
            <MvFormField :label="t('partners.priceType.type')">
                <MvSelect v-model="picked" :options="choices" />
            </MvFormField>
            <MvFormField :label="t('partners.priceType.reason')">
                <MvInput v-model="reason" />
            </MvFormField>
            <MvNotice v-if="failure" variant="warning">{{ t(failure) }}</MvNotice>
            <div class="price-type-dialog__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :disabled="!valid" :loading="saving">{{
                    t('partners.priceType.confirm')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.price-type-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.price-type-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

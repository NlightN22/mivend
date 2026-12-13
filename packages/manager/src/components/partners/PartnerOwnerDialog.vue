<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { clearPartnerOwner, setPartnerOwner } from '../../api/partnerOwner';
import { fetchResponsibleCandidates, partnerErrorKey } from '../../api/partners';

const props = defineProps<{ partnerId: string; currentId: string | null; hasOverride: boolean }>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { t } = useI18n();
const people = ref<Array<{ value: string; label: string }>>([]);
const picked = ref('');
const from = ref(new Date().toLocaleDateString('en-CA'));
const saving = ref(false);
const failure = ref('');

onMounted(() => {
    fetchResponsibleCandidates()
        .then(list => {
            people.value = list.filter(p => p.value !== props.currentId);
        })
        .catch(e => console.warn('[partners] could not load the managers:', e));
});

async function run(work: () => Promise<void>): Promise<void> {
    saving.value = true;
    failure.value = '';
    try {
        await work();
        emit('changed');
    } catch (e) {
        console.warn('[partners] could not change the account owner:', e);
        failure.value = partnerErrorKey(e, 'partners.owner.errors.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t('partners.owner.dialogTitle')"
        :close-label="t('partners.owner.close')"
        @close="emit('close')"
    >
        <form
            class="owner-dialog"
            novalidate
            @submit.prevent="picked && run(() => setPartnerOwner(partnerId, picked, from))"
        >
            <p>{{ t('partners.owner.hint') }}</p>
            <MvFormField :label="t('partners.owner.person')">
                <MvSelect
                    v-model="picked"
                    :options="[{ value: '', label: t('partners.responsible.choose') }, ...people]"
                />
            </MvFormField>
            <MvFormField :label="t('partners.owner.from')">
                <MvDateField v-model="from" />
            </MvFormField>
            <MvNotice v-if="failure" variant="warning">{{ t(failure) }}</MvNotice>
            <div class="owner-dialog__actions">
                <MvButton
                    v-if="hasOverride"
                    variant="secondary"
                    native-type="button"
                    :disabled="saving"
                    @click="run(() => clearPartnerOwner(partnerId, from))"
                    >{{ t('partners.owner.useTerritory') }}</MvButton
                >
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :disabled="!picked" :loading="saving">{{
                    t('partners.owner.confirm')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.owner-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.owner-dialog__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
}
</style>

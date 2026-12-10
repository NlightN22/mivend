<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvSelect, MvStatusBadge } from '@mivend/ui-kit';
import {
    fetchResponsibleCandidates,
    partnerErrorKey,
    updatePartner,
    type PartnerCardData,
} from '../../api/partners';

const props = defineProps<{ partner: PartnerCardData; canEdit: boolean }>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const people = ref<Array<{ value: string; label: string }>>([]);
const picked = ref('');
const saving = ref(false);
const error = ref('');

onMounted(() => {
    if (!props.canEdit) return;
    fetchResponsibleCandidates()
        .then(list => {
            people.value = list;
        })
        .catch(e => console.warn('[partners] could not load the managers:', e));
});

async function assign(): Promise<void> {
    if (!picked.value) return;
    saving.value = true;
    error.value = '';
    try {
        await updatePartner(props.partner.id, {
            name: props.partner.name,
            responsibleAdministratorId: picked.value,
        });
        emit('saved');
    } catch (e) {
        console.warn('[partners] could not assign the manager:', e);
        error.value = partnerErrorKey(e, 'partners.responsible.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvPanel>
        <div class="partner-responsible">
            <h2 class="partner-responsible__title">{{ t('partners.responsible.title') }}</h2>
            <p class="partner-responsible__current">
                <strong v-if="partner.responsibleName">{{ partner.responsibleName }}</strong>
                <MvStatusBadge v-else variant="warning">{{
                    t('partners.responsible.none')
                }}</MvStatusBadge>
            </p>
            <div v-if="canEdit" class="partner-responsible__edit">
                <MvSelect
                    v-model="picked"
                    :options="[
                        { value: '', label: t('partners.responsible.choose') },
                        ...people.filter(p => p.value !== partner.responsibleAdministratorId),
                    ]"
                />
                <MvButton :disabled="!picked" :loading="saving" @click="assign">{{
                    t(
                        partner.responsibleName
                            ? 'partners.responsible.change'
                            : 'partners.responsible.assign',
                    )
                }}</MvButton>
            </div>
            <MvNotice v-if="error" variant="warning">{{ t(error) }}</MvNotice>
        </div>
    </MvPanel>
</template>

<style scoped>
.partner-responsible {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 640px;
}

.partner-responsible__title {
    margin: 0;
    font-size: 16px;
}

.partner-responsible__current {
    margin: 0;
}

.partner-responsible__edit {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
</style>

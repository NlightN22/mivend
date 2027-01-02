<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect } from '@mivend/ui-kit';
import { assignCounterpartyBranch } from '../../api/branchlessCounterparties';
import { useBranchFilterOptions } from '../../composables/useBranchFilterOptions';

const props = defineProps<{ counterpartyId: string; name: string }>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { t } = useI18n();
const branches = useBranchFilterOptions();
const picked = ref('');
const saving = ref(false);
const failed = ref(false);

async function save(): Promise<void> {
    saving.value = true;
    failed.value = false;
    try {
        await assignCounterpartyBranch(props.counterpartyId, picked.value);
        emit('changed');
    } catch (e) {
        console.warn('[partners] could not assign the branch:', e);
        failed.value = true;
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :title="t('partners.defects.branchless.dialogTitle')"
        :close-label="t('common.cancel')"
        @close="emit('close')"
    >
        <form novalidate class="branch-assign" @submit.prevent="picked && save()">
            <p>
                <strong>{{ name }}</strong
                ><br />{{ t('partners.defects.branchless.dialogHint') }}
            </p>
            <MvFormField :label="t('partners.defects.branchless.branch')">
                <MvSelect
                    v-model="picked"
                    :options="[
                        { value: '', label: t('partners.defects.branchless.choose') },
                        ...branches,
                    ]"
                />
            </MvFormField>
            <MvNotice v-if="failed" variant="warning">{{
                t('partners.defects.branchless.failed')
            }}</MvNotice>
            <div class="branch-assign__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :disabled="!picked" :loading="saving">{{
                    t('partners.defects.branchless.confirm')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.branch-assign {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.branch-assign__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPermissionButton, MvFormField, MvNotice, MvSelect, MvSwitch } from '@mivend/ui-kit';
import { usePartnerCycleProfile } from '../../composables/usePartnerCycleProfile';

const props = defineProps<{ partnerId: string; canEdit: boolean; reason: string }>();
const { t } = useI18n();
const profile = usePartnerCycleProfile(props.partnerId);
onMounted(() => void profile.load());
const options = computed(() => [
    { value: '', label: t('cycleWindows.profile.none') },
    ...Array.from({ length: 12 }, (_, i) => ({
        value: String(i + 1),
        label: t('cycleWindows.profile.months', { n: i + 1 }),
    })),
]);
</script>

<template>
    <div class="cycle-profile" data-testid="cycle-profile">
        <h4>{{ t('cycleWindows.profile.title') }}</h4>
        <MvFormField :label="t('cycleWindows.profile.cycle')">
            <MvSelect
                v-model="profile.months.value"
                :options="options"
                :disabled="!canEdit || !profile.loaded.value"
            />
        </MvFormField>
        <div class="cycle-profile__switch">
            <MvSwitch
                v-model="profile.tender.value"
                :disabled="!canEdit || !profile.loaded.value"
                :label="t('cycleWindows.profile.tender')"
            />
        </div>
        <MvNotice v-if="profile.errorCode.value" variant="error">{{
            t('cycleWindows.profile.saveFailed')
        }}</MvNotice>
        <div class="cycle-profile__save">
            <MvPermissionButton
                :allowed="canEdit"
                :reason="reason"
                size="sm"
                variant="secondary"
                :disabled="profile.busy.value"
                @click="profile.save()"
                >{{ t('cycleWindows.profile.save') }}</MvPermissionButton
            >
        </div>
    </div>
</template>

<style scoped>
.cycle-profile {
    display: grid;
    gap: var(--space-2);
}
.cycle-profile__switch {
    padding-bottom: 16px;
}
.cycle-profile__save {
    padding-bottom: 16px;
}
</style>

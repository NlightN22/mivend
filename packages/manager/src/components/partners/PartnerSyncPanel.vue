<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvFormField,
    MvInput,
    MvNotice,
    MvPanel,
    MvSelect,
} from '@mivend/ui-kit';
import { MAX_SYNC_INTERVAL, MIN_SYNC_INTERVAL } from '../../api/partnerSync';
import { formatDateTime } from '../../i18n/format';
import { usePartnerSync } from '../../composables/usePartnerSync';

const { t } = useI18n();
const form = usePartnerSync(t('partnerSync.form.choose'));
const { store } = form;
const settings = computed(() => store.settings);
const groupLabel = computed(() => {
    const g = settings.value?.group;
    return g ? `${g.path ? `${g.path} › ` : ''}${g.name}` : '';
});
</script>

<template>
    <MvErrorState
        v-if="store.loadFailed"
        :title="t('partnerSync.loadFailedTitle')"
        :message="t('partnerSync.loadFailedMessage')"
        :retry-label="t('common.retry')"
        @retry="store.load"
    />
    <div v-else class="partner-sync">
        <MvPanel :title="t('partnerSync.state.title')">
            <p v-if="settings?.enabled" class="partner-sync__state">
                {{ t('partnerSync.state.on', { group: groupLabel }) }}
            </p>
            <p v-else class="partner-sync__state">{{ t('partnerSync.state.off') }}</p>
            <p class="partner-sync__muted">
                <template v-if="settings?.lastRun">
                    {{
                        t('partnerSync.state.lastRun', {
                            at: formatDateTime(settings.lastRun.at),
                            written: settings.lastRun.written,
                            flagged: settings.lastRun.flagged,
                        })
                    }}
                </template>
                <template v-else>{{ t('partnerSync.state.neverRun') }}</template>
            </p>
        </MvPanel>
        <MvPanel :title="t('partnerSync.form.title')">
            <form class="partner-sync__form" @submit.prevent="form.submit">
                <MvFormField :label="t('partnerSync.form.group')">
                    <MvSelect v-model="form.groupId.value" :options="form.options.value" />
                </MvFormField>
                <p class="partner-sync__muted">{{ t('partnerSync.form.subtree') }}</p>
                <MvFormField
                    :label="t('partnerSync.form.interval')"
                    :error="
                        form.intervalValid.value
                            ? ''
                            : t('partnerSync.errors.intervalInvalid', {
                                  min: MIN_SYNC_INTERVAL,
                                  max: MAX_SYNC_INTERVAL,
                              })
                    "
                >
                    <MvInput
                        v-model="form.interval.value"
                        type="number"
                        inputmode="numeric"
                        :error="!form.intervalValid.value"
                    />
                </MvFormField>
                <MvNotice v-if="store.errorKey" variant="error">
                    {{ t(store.errorKey, { min: MIN_SYNC_INTERVAL, max: MAX_SYNC_INTERVAL }) }}
                </MvNotice>
                <div class="partner-sync__actions">
                    <MvButton
                        native-type="submit"
                        :disabled="!form.canSave.value"
                        :loading="store.saving"
                    >
                        {{ t('partnerSync.form.save') }}
                    </MvButton>
                    <MvButton
                        variant="secondary"
                        :disabled="store.saving || !settings?.enabled"
                        @click="form.turnOff"
                    >
                        {{ t('partnerSync.form.turnOff') }}
                    </MvButton>
                </div>
            </form>
        </MvPanel>
        <MvNotice variant="warning">{{ t('partnerSync.productionNote') }}</MvNotice>
    </div>
</template>

<style scoped>
.partner-sync {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 720px;
}

.partner-sync__form {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.partner-sync__state {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 700;
}

.partner-sync__muted {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.partner-sync__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
}
</style>

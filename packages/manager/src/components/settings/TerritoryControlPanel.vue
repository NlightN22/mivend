<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvFormField, MvMultiSelect, MvNotice, MvPanel } from '@mivend/ui-kit';
import { useTerritoryControl } from '../../composables/useTerritoryControl';

const { t } = useI18n();
const control = useTerritoryControl();
</script>

<template>
    <section class="territory-control">
        <h2 class="territory-control__title">{{ t('salesChannels.territoryControl.title') }}</h2>
        <p class="territory-control__hint">{{ t('salesChannels.territoryControl.hint') }}</p>
        <MvErrorState
            :retry-label="t('common.retry')"
            v-if="control.failed.value"
            :title="t('salesChannels.territoryControl.loadFailedTitle')"
            :message="t('salesChannels.territoryControl.loadFailedMessage')"
        />
        <template v-else>
            <MvNotice v-if="control.actionFailed.value" variant="error">
                {{ t('salesChannels.territoryControl.actionFailed') }}
            </MvNotice>
            <p v-if="!control.loading.value && !control.channels.value.length">
                {{ t('salesChannels.territoryControl.noChannels') }}
            </p>
            <MvPanel v-for="channel in control.channels.value" :key="channel.id">
                <MvFormField :label="channel.name">
                    <MvMultiSelect
                        :model-value="control.selected.value[channel.id] ?? []"
                        :options="
                            control.groups.value.map(g => ({
                                value: g.erpId,
                                label: `${g.path ? `${g.path} › ` : ''}${g.name} (${g.counterparties})`,
                            }))
                        "
                        @update:model-value="control.change(channel.id, $event)"
                    />
                </MvFormField>
            </MvPanel>
        </template>
    </section>
</template>

<style scoped>
.territory-control {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 28px;
}

.territory-control__title {
    margin: 0;
    font-size: 18px;
}

.territory-control__hint {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>

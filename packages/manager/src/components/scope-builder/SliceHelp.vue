<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvHelpHint } from '@mivend/ui-kit';
import type { SettingsScopeSlice } from '../../api/commercialSettings';

const props = defineProps<{ slice: SettingsScopeSlice | undefined }>();
const { t, te } = useI18n();
const label = (group: string, code: string): string =>
    te(`settingsCommercial.${group}.${code}`) ? t(`settingsCommercial.${group}.${code}`) : code;
const name = computed(() => (props.slice ? label('slice', props.slice.key) : ''));
const lines = computed(() => {
    const s = props.slice;
    if (!s) return [];
    return [
        ['subject', label('subject', s.subject)],
        ['context', label('context', s.context)],
        ['valueType', label('valueType', s.valueType)],
        ...(s.unit ? [['unit', label('unit', s.unit)]] : []),
        [
            'freshness',
            s.freshnessMaxAgeHours
                ? `${label('freshness', s.freshness)}, ${t('settingsCommercial.sliceHelp.upTo', { n: s.freshnessMaxAgeHours })}`
                : label('freshness', s.freshness),
        ],
        ['missingMeaning', label('missingMeaning', s.missingMeaning)],
    ];
});
</script>

<template>
    <MvHelpHint
        v-if="slice"
        :label="t('settingsCommercial.sliceHelp.ask', { name })"
        :title="name"
        :text="t('settingsCommercial.sliceHelp.intro')"
    >
        <dl class="slice-help" data-testid="slice-help-list">
            <template v-for="[key, value] in lines" :key="key">
                <dt>{{ t(`settingsCommercial.sliceHelp.field.${key}`) }}</dt>
                <dd>{{ value }}</dd>
            </template>
        </dl>
    </MvHelpHint>
</template>

<style scoped>
.slice-help {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 4px 12px;
    margin: 8px 0 0;
    font-size: 13px;
}

.slice-help dt {
    color: var(--app-text-grey);
}

.slice-help dd {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>

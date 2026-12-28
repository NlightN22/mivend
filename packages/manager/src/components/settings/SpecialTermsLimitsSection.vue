<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvStatusBadge } from '@mivend/ui-kit';
import { useSpecialTermsLimits } from '../../composables/useSpecialTermsLimits';

const { t } = useI18n();
const limits = useSpecialTermsLimits();
const drafts = ref<Record<string, string>>({});
const saving = ref<string | null>(null);
const saved = ref<string | null>(null);
const saveError = ref(false);

const maxOf = (code: string): number => (code === 'max-months' ? 120 : 100);
const isValid = (code: string): boolean => {
    const text = (drafts.value[code] ?? '').trim();
    return /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= maxOf(code);
};
const isDirty = (code: string): boolean =>
    (drafts.value[code] ?? '').trim() !==
    String(limits.rows.value.find(r => r.code === code)?.value);

onMounted(async () => {
    await limits.load();
    drafts.value = Object.fromEntries(limits.rows.value.map(r => [r.code, String(r.value)]));
});

async function save(code: string): Promise<void> {
    if (!isValid(code) || !isDirty(code)) return;
    saving.value = code;
    saved.value = null;
    saveError.value = false;
    try {
        await limits.save(code, Number(drafts.value[code]));
        saved.value = code;
    } catch (e) {
        console.warn('[special terms] could not save the limit:', e);
        saveError.value = true;
    } finally {
        saving.value = null;
    }
}
</script>

<template>
    <MvNotice v-if="limits.failed.value" variant="error">{{
        t('settingsSystem.policies.specialTermsLimits.loadFailed')
    }}</MvNotice>
    <template v-else>
        <p class="limits__lead">{{ t('settingsSystem.policies.specialTermsLimits.lead') }}</p>
        <MvNotice v-if="saveError" variant="error">{{
            t('settingsSystem.policies.specialTermsLimits.saveFailed')
        }}</MvNotice>
        <div class="limits__grid">
            <div v-for="row in limits.rows.value" :key="row.code" class="limits__row">
                <MvFormField
                    :label="
                        t(
                            `settingsSystem.policies.specialTermsLimits.codes.${row.code.replace(/[.-]/g, '_')}`,
                        )
                    "
                    :error="
                        drafts[row.code] && !isValid(row.code)
                            ? t('settingsSystem.policies.specialTermsLimits.invalid', {
                                  max: maxOf(row.code),
                              })
                            : undefined
                    "
                >
                    <MvInput
                        v-model="drafts[row.code]"
                        type="text"
                        inputmode="numeric"
                        :disabled="saving === row.code"
                        :error="Boolean(drafts[row.code]) && !isValid(row.code)"
                    />
                </MvFormField>
                <div class="limits__actions">
                    <MvButton
                        variant="secondary"
                        :disabled="!isDirty(row.code) || !isValid(row.code) || saving !== null"
                        @click="save(row.code)"
                        >{{ t('settingsSystem.policies.specialTermsLimits.save') }}</MvButton
                    >
                    <MvStatusBadge v-if="saved === row.code" variant="success">{{
                        t('settingsSystem.policies.specialTermsLimits.saved')
                    }}</MvStatusBadge>
                </div>
            </div>
        </div>
    </template>
</template>

<style scoped>
.limits__lead {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    margin: 0 0 12px;
}

.limits__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 12px;
}

.limits__row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.limits__actions {
    display: flex;
    align-items: center;
    gap: 8px;
}
</style>

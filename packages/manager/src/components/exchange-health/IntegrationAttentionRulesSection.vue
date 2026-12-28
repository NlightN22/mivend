<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvStatusBadge } from '@mivend/ui-kit';
import { useAttentionRules } from '../../composables/useAttentionRules';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const authStore = useAuthStore();
const canEdit = authStore.hasPermission('ManageErpIntegration');
const { rules, drafts, loadFailed, saving, saved, saveError, isDirty, isValid, save } =
    useAttentionRules();
</script>

<template>
    <MvNotice v-if="loadFailed" variant="error">{{
        t('exchangeHealth.common.loadFailedMessage')
    }}</MvNotice>
    <template v-else>
        <p class="rules__intro">{{ t('exchangeHealth.attentionRules.intro') }}</p>
        <p v-if="!canEdit" class="rules__intro">
            {{ t('exchangeHealth.attentionRules.needsRight') }}
        </p>
        <MvNotice v-if="saveError" variant="error">{{
            t('exchangeHealth.attentionRules.saveFailed')
        }}</MvNotice>
        <div class="rules__grid">
            <div v-for="rule in rules" :key="rule.code" class="rules__row">
                <MvFormField
                    :label="
                        t(`exchangeHealth.attentionRules.codes.${rule.code.replace(/[.-]/g, '_')}`)
                    "
                    :error="
                        drafts[rule.code] && !isValid(rule.code)
                            ? t('exchangeHealth.attentionRules.invalid')
                            : undefined
                    "
                >
                    <MvInput
                        v-model="drafts[rule.code]"
                        type="text"
                        inputmode="numeric"
                        :disabled="!canEdit || saving === rule.code"
                        :error="Boolean(drafts[rule.code]) && !isValid(rule.code)"
                    />
                </MvFormField>
                <div class="rules__actions">
                    <MvButton
                        variant="secondary"
                        :disabled="
                            !canEdit ||
                            !isDirty(rule.code) ||
                            !isValid(rule.code) ||
                            saving !== null
                        "
                        @click="save(rule.code)"
                        >{{ t('exchangeHealth.attentionRules.save') }}</MvButton
                    >
                    <MvStatusBadge v-if="saved === rule.code" variant="success">{{
                        t('exchangeHealth.attentionRules.saved')
                    }}</MvStatusBadge>
                </div>
            </div>
        </div>
    </template>
</template>

<style scoped>
.rules__intro {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    margin: 0;
}

.rules__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 12px;
}

.rules__row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.rules__actions {
    display: flex;
    align-items: center;
    gap: 8px;
}
</style>

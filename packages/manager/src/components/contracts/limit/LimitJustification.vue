<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton } from '@mivend/ui-kit';
import {
    MAX_JUSTIFICATION,
    MIN_JUSTIFICATION,
    justificationProblem,
} from '../../../api/contractLimitRules';

const text = defineModel<string>({ required: true });
const { t } = useI18n();
const showExample = ref(false);
const length = computed(() => text.value.trim().length);
const problem = computed(() => justificationProblem(text.value));

function insertTemplate(): void {
    const template = t('contracts.limit.template');
    text.value = text.value.trim() ? `${text.value.trim()}\n\n${template}` : template;
}
</script>

<template>
    <div class="justification">
        <label class="justification__field">
            <span>{{ t('contracts.limit.justification') }}</span>
            <span class="justification__help">{{ t('contracts.limit.justificationHint') }}</span>
            <textarea
                v-model="text"
                rows="8"
                :maxlength="MAX_JUSTIFICATION"
                data-testid="limit-justification"
            />
        </label>
        <div class="justification__bar">
            <span
                class="justification__count"
                :class="{ 'justification__count--short': problem === 'short' }"
                data-testid="limit-count"
                >{{
                    t('contracts.limit.justificationCount', {
                        count: length,
                        min: MIN_JUSTIFICATION,
                    })
                }}</span
            >
            <MvButton variant="secondary" data-testid="limit-template" @click="insertTemplate">{{
                t('contracts.limit.insertTemplate')
            }}</MvButton>
            <MvButton
                variant="secondary"
                data-testid="limit-example-toggle"
                @click="showExample = !showExample"
                >{{
                    showExample
                        ? t('contracts.limit.hideExample')
                        : t('contracts.limit.showExample')
                }}</MvButton
            >
        </div>
        <p v-if="length > 0 && problem === 'short'" class="justification__problem">
            {{ t('contracts.limit.justificationShort', { min: MIN_JUSTIFICATION }) }}
        </p>
        <p v-else-if="problem === 'placeholder'" class="justification__problem">
            {{ t('contracts.limit.justificationPlaceholder') }}
        </p>
        <pre v-if="showExample" class="justification__example" data-testid="limit-example">{{
            t('contracts.limit.example')
        }}</pre>
    </div>
</template>

<style scoped>
.justification {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.justification__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
}

.justification__help {
    font-size: 13px;
    font-weight: 400;
    color: var(--el-text-color-secondary);
}

.justification__field textarea {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    background: var(--app-surface);
    color: var(--el-text-color-primary);
    font-family: inherit;
    font-size: 14px;
    font-weight: 400;
    resize: vertical;
}

.justification__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.justification__count {
    flex: 1 1 auto;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.justification__count--short,
.justification__problem {
    color: var(--el-color-warning);
}

.justification__problem {
    margin: 0;
    font-size: 13px;
}

.justification__example {
    margin: 0;
    padding: 10px 12px;
    border: 1px dashed var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    font-family: inherit;
    font-size: 13px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
</style>

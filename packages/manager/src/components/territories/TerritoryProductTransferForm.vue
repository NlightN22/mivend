<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import { useProductTransfer } from '../../composables/useProductTransfer';
import TerritoryProductTransferPreview from './TerritoryProductTransferPreview.vue';
import TerritoryRuleCard from './TerritoryRuleCard.vue';

const props = defineProps<{ territoryId: string; channelId: string }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { t } = useI18n();
const form = useProductTransfer({ id: props.territoryId, channelId: props.channelId });

async function submit(): Promise<void> {
    if (await form.submit()) emit('done');
}
</script>

<template>
    <form class="product-transfer" novalidate @submit.prevent="submit">
        <h2 class="product-transfer__title">{{ t('territories.productTransfer.title') }}</h2>
        <p class="product-transfer__hint">{{ t('territories.productTransfer.hint') }}</p>
        <MvFormField :label="t('territories.transfer.target')">
            <MvSelect
                v-model="form.targetId.value"
                :options="[
                    { value: '', label: t('territories.transfer.targetPlaceholder') },
                    ...form.targets.value,
                ]"
            />
        </MvFormField>
        <h3 class="product-transfer__sub">{{ t('territories.productTransfer.selection') }}</h3>
        <template v-for="(draft, at) in form.drafts.value" :key="draft.key">
            <span v-if="at > 0" class="product-transfer__or">{{
                t('territoryProduct.range.or')
            }}</span>
            <TerritoryRuleCard
                :draft="draft"
                :labels="form.labels"
                valid-from=""
                :index="at"
                no-validity
                @update:draft="form.update"
                @remove="form.remove(draft.key)"
            />
        </template>
        <p v-if="!form.drafts.value.length" class="product-transfer__hint">
            {{ t('territories.productTransfer.selectionEmpty') }}
        </p>
        <MvButton
            class="product-transfer__add"
            variant="secondary"
            native-type="button"
            @click="form.addRule"
            >{{ t('territories.productTransfer.addRule') }}</MvButton
        >
        <p v-if="form.pending.value" class="product-transfer__hint">
            {{ t('territories.productTransfer.previewPending') }}
        </p>
        <MvNotice v-else-if="form.previewFailed.value" variant="warning">
            {{ t('territories.productTransfer.previewFailed') }}
            <span class="product-transfer__detail">{{ form.previewFailed.value }}</span>
        </MvNotice>
        <TerritoryProductTransferPreview
            v-else-if="form.preview.value"
            :preview="form.preview.value"
        />
        <p v-else class="product-transfer__hint">
            {{ t('territories.productTransfer.incomplete') }}
        </p>
        <MvFormField :label="t('territories.transfer.reason')">
            <MvInput v-model="form.reason.value" :maxlength="2000" />
        </MvFormField>
        <MvNotice v-if="form.submitError.value" variant="warning">
            {{ t('territories.productTransfer.failed') }}
            <span class="product-transfer__detail">{{ form.submitError.value }}</span>
        </MvNotice>
        <div class="product-transfer__actions">
            <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                t('common.cancel')
            }}</MvButton>
            <MvButton
                native-type="submit"
                :loading="form.saving.value"
                :disabled="!form.canSubmit.value"
                >{{ t('territories.transfer.confirm') }}</MvButton
            >
        </div>
    </form>
</template>

<style scoped>
.product-transfer {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 960px;
}

@media (max-width: 1180px) {
    .product-transfer {
        padding-bottom: calc(var(--mv-bottom-bar-height) + 16px);
    }
}

.product-transfer__title,
.product-transfer__sub,
.product-transfer__hint {
    margin: 0;
}

.product-transfer__title {
    font-size: 18px;
}

.product-transfer__sub {
    font-size: 15px;
}

.product-transfer__hint {
    color: var(--app-text-body2);
    font-size: 14px;
}

.product-transfer__or {
    align-self: center;
    color: var(--app-text-grey);
    font-size: 11px;
    font-weight: 600;
}

.product-transfer__add {
    align-self: flex-start;
}

.product-transfer__detail {
    display: block;
    font-size: 12px;
}

.product-transfer__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

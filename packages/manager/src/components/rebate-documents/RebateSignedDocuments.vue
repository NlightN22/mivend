<script setup lang="ts">
import { ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvNotice,
    MvPanel,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { useRebateSignedDocuments } from '../../composables/useRebateSignedDocuments';

const props = defineProps<{ uuid: string; canUpload: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t, te } = useI18n();
const docs = useRebateSignedDocuments(toRef(props, 'uuid'), () => emit('changed'));
const inputs = ref<Record<string, HTMLInputElement | null>>({});
const pending = ref<{ contractId: string; kind: string } | null>(null);

const kindLabel = (kind: string): string =>
    te(`rebateDocuments.kinds.${kind}`) ? t(`rebateDocuments.kinds.${kind}`) : kind;
const slot = (contractId: string, kind: string): string => `${contractId}:${kind}`;

function choose(contractId: string, kind: string): void {
    pending.value = { contractId, kind };
    inputs.value[slot(contractId, kind)]?.click();
}
function picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const target = pending.value;
    if (file && target) void docs.upload(target.contractId, target.kind, file);
}
</script>

<template>
    <MvPanel :title="t('rebateDocuments.signed.title')" data-testid="rebate-signed-documents">
        <p class="signed__hint">{{ t('rebateDocuments.signed.hint') }}</p>
        <MvSkeleton v-if="docs.loading.value && !docs.data.value" />
        <MvErrorState
            v-else-if="docs.failed.value || !docs.data.value"
            :retry-label="t('common.retry')"
            :title="t('rebateDocuments.signed.loadFailed')"
            :message="t('rebateDocuments.signed.loadFailedHint')"
            @retry="docs.reload"
        />
        <template v-else>
            <MvStatusBadge :variant="docs.data.value.complete ? 'success' : 'warning'">{{
                docs.data.value.complete
                    ? t('rebateDocuments.signed.complete')
                    : t('rebateDocuments.signed.incomplete')
            }}</MvStatusBadge>
            <p v-if="docs.data.value.blocking && !docs.data.value.complete" class="signed__hint">
                {{ t('rebateDocuments.signed.blocking') }}
            </p>
            <p v-if="docs.data.value.defaulted" class="signed__hint">
                {{ t('rebateDocuments.signed.defaulted') }}
            </p>
            <p v-if="!docs.data.value.contracts.length" class="signed__hint">
                {{ t('rebateDocuments.signed.none') }}
            </p>
            <ul class="signed__list">
                <li
                    v-for="row in docs.data.value.contracts"
                    :key="row.contractId"
                    class="signed__item"
                    data-testid="signed-contract"
                >
                    <div class="signed__head">
                        <strong>{{
                            t('rebateDocuments.covered.contract', { number: row.contractNumber })
                        }}</strong>
                        <span v-if="row.contractName" class="signed__name">{{
                            row.contractName
                        }}</span>
                        <MvStatusBadge :variant="row.missing.length ? 'warning' : 'success'">{{
                            row.missing.length
                                ? t('rebateDocuments.signed.status.missing')
                                : t('rebateDocuments.signed.status.complete')
                        }}</MvStatusBadge>
                    </div>
                    <div v-for="file in row.attached" :key="file.uuid" class="signed__file">
                        <a :href="file.downloadUrl">{{ file.fileName }}</a>
                        <span class="signed__name">{{ kindLabel(file.kind) }}</span>
                        <template v-if="canUpload">
                            <input
                                :ref="
                                    el =>
                                        (inputs[slot(row.contractId, file.kind)] =
                                            el as HTMLInputElement | null)
                                "
                                type="file"
                                class="signed__input"
                                :aria-label="kindLabel(file.kind)"
                                @change="picked"
                            />
                            <MvButton
                                size="sm"
                                variant="secondary"
                                native-type="button"
                                :disabled="!!docs.uploading.value"
                                @click="choose(row.contractId, file.kind)"
                                >{{ t('rebateDocuments.signed.replace') }}</MvButton
                            >
                        </template>
                    </div>
                    <div v-for="kind in row.missing" :key="kind" class="signed__file">
                        <span class="signed__missing">{{ kindLabel(kind) }}</span>
                        <template v-if="canUpload">
                            <input
                                :ref="
                                    el =>
                                        (inputs[slot(row.contractId, kind)] =
                                            el as HTMLInputElement | null)
                                "
                                type="file"
                                class="signed__input"
                                :aria-label="kindLabel(kind)"
                                @change="picked"
                            />
                            <MvButton
                                size="sm"
                                native-type="button"
                                :loading="docs.uploading.value === slot(row.contractId, kind)"
                                :disabled="!!docs.uploading.value"
                                @click="choose(row.contractId, kind)"
                                >{{
                                    t('rebateDocuments.signed.attach', { kind: kindLabel(kind) })
                                }}</MvButton
                            >
                        </template>
                    </div>
                </li>
            </ul>
            <MvNotice v-if="docs.uploadError.value" variant="error">{{
                docs.uploadError.value
            }}</MvNotice>
        </template>
    </MvPanel>
</template>

<style scoped>
.signed__hint {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.signed__list {
    display: grid;
    gap: 12px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}

.signed__item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}

.signed__head,
.signed__file {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    min-width: 0;
}

.signed__file {
    padding-left: 8px;
    overflow-wrap: anywhere;
}

.signed__name {
    font-size: 13px;
    color: var(--app-text-grey);
    overflow-wrap: anywhere;
}

.signed__missing {
    font-size: 13px;
}

.signed__input {
    display: none;
}
</style>

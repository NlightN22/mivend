<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvEntityActionButton, MvNotice } from '@mivend/ui-kit';
import { contractFileErrorMessage } from '../../api/contractFileErrors';
import { deleteContractFile, uploadAmendmentFile } from '../../api/contractFiles';
import type { ContractAmendmentView } from '../../api/contracts';
import { formatDateTime, formatFileSize } from '../../i18n/format';

const props = defineProps<{
    contractId: string;
    amendment: ContractAmendmentView;
    canManage: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();

const picker = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const error = ref('');

async function run(work: () => Promise<void>): Promise<void> {
    busy.value = true;
    error.value = '';
    try {
        await work();
        emit('changed');
    } catch (e) {
        error.value = contractFileErrorMessage(e, (key, params) => t(key, params));
    } finally {
        busy.value = false;
    }
}

function attach(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0];
    if (!chosen) return;
    void run(async () => {
        await uploadAmendmentFile(props.contractId, props.amendment.id, chosen);
    }).finally(() => {
        input.value = '';
    });
}
</script>

<template>
    <div class="amendment-files">
        <ul v-if="amendment.files.length" class="amendment-files__list">
            <li v-for="f in amendment.files" :key="f.uuid" class="amendment-files__item">
                <div class="amendment-files__meta">
                    <a :href="f.downloadUrl" class="amendment-files__name">{{ f.fileName }}</a>
                    <span class="amendment-files__sub">
                        {{ formatFileSize(f.sizeBytes) }} ·
                        {{ formatDateTime(f.createdAt as string) }}
                        <template v-if="f.uploadedBy"> · {{ f.uploadedBy }}</template>
                    </span>
                </div>
                <MvEntityActionButton
                    v-if="canManage"
                    size="sm"
                    action="delete"
                    :disabled="busy"
                    :label="t('contracts.amendments.files.delete')"
                    @click="run(() => deleteContractFile(f.uuid))"
                />
            </li>
        </ul>
        <p v-else class="amendment-files__sub">{{ t('contracts.amendments.files.empty') }}</p>
        <div v-if="canManage" class="amendment-files__form">
            <input
                ref="picker"
                class="amendment-files__input"
                type="file"
                accept="application/pdf,image/*"
                :disabled="busy"
                :aria-label="t('contracts.amendments.files.choose')"
                @change="attach"
            />
            <MvButton size="sm" :disabled="busy" @click="picker?.click()">
                {{ t('contracts.amendments.files.attach') }}
            </MvButton>
        </div>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
    </div>
</template>

<style scoped>
.amendment-files {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.amendment-files__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.amendment-files__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.amendment-files__meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.amendment-files__name {
    overflow-wrap: anywhere;
    font-weight: 600;
}

.amendment-files__sub {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.amendment-files__input {
    display: none;
}

.amendment-files__form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}
</style>

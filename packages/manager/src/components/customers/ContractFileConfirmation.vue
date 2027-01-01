<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvCopyButton,
    MvDateField,
    MvNotice,
    MvPermissionButton,
    MvSelect,
    MvStatusBadge,
} from '@mivend/ui-kit';
import {
    CONTRACT_FILE_ORIGINS,
    confirmContractFile,
    type ContractFileItem,
} from '../../api/contractFiles';
import { contractFileErrorMessage } from '../../api/contractFileErrors';
import ContractFileVerification from './ContractFileVerification.vue';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { formatDate } from '../../i18n/format';

const props = defineProps<{ file: ContractFileItem }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const gate = usePermissionGate('ManageContractFiles');

const editing = ref(false);
const origin = ref<string>(props.file.origin ?? 'client-form');
const signedOn = ref(props.file.signedOn ?? '');
const busy = ref(false);
const error = ref('');

const confirmed = computed(() => props.file.confirmedAt != null);
const acknowledge = ref(false);
// A scan whose code names another document is confirmed only after the person says they checked it.
const needsAcknowledgement = computed(
    () => props.file.verificationStatus === 'mismatch' && !props.file.mismatchAcknowledged,
);
const originOptions = computed(() =>
    CONTRACT_FILE_ORIGINS.map(value => ({
        value,
        label: t(`customers.contracts.confirmation.origin.${value}`),
    })),
);

async function save(): Promise<void> {
    busy.value = true;
    error.value = '';
    try {
        await confirmContractFile(
            props.file.uuid,
            origin.value,
            signedOn.value,
            confirmed.value,
            acknowledge.value,
        );
        editing.value = false;
        emit('changed');
    } catch (e) {
        error.value = contractFileErrorMessage(e, (k, params) => t(k, params));
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div class="file-confirmation">
        <div class="file-confirmation__state">
            <MvStatusBadge :variant="confirmed ? 'success' : 'warning'">
                {{
                    t(
                        confirmed
                            ? 'customers.contracts.confirmation.confirmed'
                            : 'customers.contracts.confirmation.unconfirmed',
                    )
                }}
            </MvStatusBadge>
            <span v-if="confirmed" class="file-confirmation__sub">
                {{ t(`customers.contracts.confirmation.origin.${file.origin}`) }} ·
                {{ file.signedOn ? formatDate(`${file.signedOn}T00:00:00`) : '' }}
                <template v-if="file.confirmedBy">
                    ·
                    {{
                        t('customers.contracts.confirmation.confirmedBy', {
                            name: file.confirmedBy,
                        })
                    }}
                </template>
            </span>
            <MvPermissionButton
                v-if="!editing"
                size="sm"
                variant="secondary"
                :allowed="gate.allowed.value"
                :reason="gate.reason.value"
                @click="editing = true"
            >
                {{
                    t(
                        confirmed
                            ? 'customers.contracts.confirmation.correct'
                            : 'customers.contracts.confirmation.confirm',
                    )
                }}
            </MvPermissionButton>
        </div>
        <ContractFileVerification :file="file" />
        <span class="file-confirmation__sub file-confirmation__print">
            {{ t('customers.contracts.confirmation.fingerprint') }}
            <code :title="file.sha256 ?? ''">{{ file.sha256?.slice(0, 12) }}</code>
            <MvCopyButton
                :value="file.sha256 ?? ''"
                :label="t('customers.contracts.confirmation.fingerprint')"
            />
        </span>
        <div v-if="editing" class="file-confirmation__form">
            <MvSelect
                v-model="origin"
                :options="originOptions"
                :disabled="busy"
                :title="t('customers.contracts.confirmation.originLabel')"
            />
            <MvDateField v-model="signedOn" :error="!!error" />
            <MvCheckbox
                v-if="needsAcknowledgement"
                v-model="acknowledge"
                :disabled="busy"
                data-testid="acknowledge-mismatch"
            >
                {{ t('customers.contracts.verification.acknowledge') }}
            </MvCheckbox>
            <div class="file-confirmation__actions">
                <MvButton
                    size="sm"
                    :disabled="busy || !signedOn || (needsAcknowledgement && !acknowledge)"
                    @click="save"
                >
                    {{ t('customers.contracts.confirmation.save') }}
                </MvButton>
                <MvButton size="sm" variant="secondary" :disabled="busy" @click="editing = false">
                    {{ t('customers.contracts.confirmation.cancel') }}
                </MvButton>
            </div>
            <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
        </div>
    </div>
</template>

<style scoped>
.file-confirmation {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 6px;
}

.file-confirmation__state,
.file-confirmation__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.file-confirmation__form {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 320px;
}

.file-confirmation__print {
    display: flex;
    align-items: center;
    gap: 6px;
}

.file-confirmation__sub {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}
</style>

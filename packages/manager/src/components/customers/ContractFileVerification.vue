<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvStatusBadge } from '@mivend/ui-kit';

import type { ContractFileItem } from '../../api/contractFiles';

const props = defineProps<{ file: ContractFileItem }>();
const { t } = useI18n();

const VARIANTS: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
    found: 'success',
    partial: 'warning',
    mismatch: 'danger',
    'no-code': 'neutral',
    unreadable: 'warning',
    pending: 'neutral',
};

interface Facts {
    pages?: number;
    issuedPages?: number | null;
    documentNumber?: string | null;
    failed?: string[];
}

const facts = computed<Facts>(() => (props.file.verificationFacts ?? {}) as Facts);
const status = computed(() => props.file.verificationStatus ?? '');
const reasons = computed(() =>
    (facts.value.failed ?? []).map(code =>
        t(`customers.contracts.verification.reason.${code}`, {
            pages: facts.value.pages ?? 0,
            issued: facts.value.issuedPages ?? 0,
        }),
    ),
);
</script>

<template>
    <div v-if="status" class="file-verification" data-testid="file-verification">
        <div class="file-verification__head">
            <span class="file-verification__title">
                {{ t('customers.contracts.verification.title') }}
            </span>
            <MvStatusBadge :variant="VARIANTS[status] ?? 'neutral'">
                {{ t(`customers.contracts.verification.status.${status}`) }}
            </MvStatusBadge>
            <span v-if="facts.documentNumber" class="file-verification__sub">
                {{
                    t('customers.contracts.verification.document', { number: facts.documentNumber })
                }}
            </span>
        </div>
        <ul v-if="reasons.length" class="file-verification__reasons">
            <li v-for="reason in reasons" :key="reason">{{ reason }}</li>
        </ul>
        <span class="file-verification__sub">
            {{ t('customers.contracts.verification.signatureNotChecked') }}
        </span>
    </div>
</template>

<style scoped>
.file-verification {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.file-verification__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.file-verification__title {
    font-size: 12px;
    font-weight: 600;
}

.file-verification__sub {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.file-verification__reasons {
    margin: 0;
    padding-left: 18px;
    font-size: 12px;
}
</style>

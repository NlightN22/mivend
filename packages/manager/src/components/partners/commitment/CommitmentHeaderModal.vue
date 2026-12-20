<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import { fetchContractReferenceLists } from '../../../api/contracts';
import {
    createPartnerCommitment,
    updatePartnerCommitment,
    type PartnerCommitmentHeader,
} from '../../../api/partnerCommitmentTree';
import { partnerCommitmentFailure } from '../../../composables/usePartnerCommitmentTree';
import { plainNumber } from '../../../utils/partnerCommitmentDraft';
import ScopeFields from './ScopeFields.vue';

const props = defineProps<{ partnerId: string; commitment: PartnerCommitmentHeader | null }>();
const emit = defineEmits<{ close: []; saved: [id: string] }>();
const { t } = useI18n();

const c = props.commitment;
const effective = c?.status === 'effective';
const fields = reactive({
    kind: c?.kind ?? 'amount',
    currency: c?.currency ?? '',
    scope: c?.scope ?? 'contract',
    brandManufacturerId: c?.brandManufacturerId ?? '',
    productCategoryId: c?.productCategoryId ?? '',
    target: c ? plainNumber(c.target) : '',
    mode: c?.mode ?? 'target',
    validFrom: c?.validFrom ?? '',
    validTo: c?.validTo ?? '',
});
const currencies = ref<string[]>(c?.currency ? [c.currency] : []);
const saving = ref(false);
const failure = ref('');

onMounted(async () => {
    try {
        const lists = await fetchContractReferenceLists();
        currencies.value = lists.currencies;
        fields.currency ||= lists.defaultCurrency;
    } catch (e) {
        failure.value = partnerCommitmentFailure(e);
    }
});

const options = (prefix: string, values: string[]) =>
    values.map(value => ({ value, label: t(`partnerCommitmentTree.${prefix}.${value}`) }));
const kinds = options('kind', ['amount', 'volume', 'weight']);
const modes = options('mode', ['target', 'enforced']);
const currencyOptions = computed(() => currencies.value.map(v => ({ value: v, label: v })));
const complete = computed(
    () => Number(fields.target) > 0 && !!fields.validFrom && !!fields.validTo,
);

async function save(): Promise<void> {
    if (!complete.value) return;
    saving.value = true;
    failure.value = '';
    const common = {
        scope: fields.scope,
        brandManufacturerId: fields.scope === 'brand' ? fields.brandManufacturerId : null,
        productCategoryId: fields.scope === 'category' ? fields.productCategoryId : null,
        target: fields.target.trim(),
        mode: fields.mode,
        validFrom: fields.validFrom,
        validTo: fields.validTo,
    };
    try {
        if (c) {
            await updatePartnerCommitment({ id: c.id, expectedVersion: c.version, ...common });
            emit('saved', c.id);
        } else {
            const created = await createPartnerCommitment({
                ...common,
                partnerId: props.partnerId,
                kind: fields.kind,
                currency: fields.kind === 'amount' ? fields.currency : null,
            });
            emit('saved', created.id);
        }
    } catch (e) {
        failure.value = partnerCommitmentFailure(e);
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvModal
        :close-label="t('partnerCommitmentTree.action.close')"
        :title="t(`partnerCommitmentTree.header.${c ? 'edit' : 'create'}`)"
        @close="emit('close')"
    >
        <form class="header-form" @submit.prevent="save">
            <MvFormField :label="t('partnerCommitmentTree.field.kind')">
                <MvSelect v-model="fields.kind" :options="kinds" :disabled="!!c" />
            </MvFormField>
            <MvFormField
                v-if="fields.kind === 'amount'"
                :label="t('partnerCommitmentTree.field.currency')"
            >
                <MvSelect v-model="fields.currency" :options="currencyOptions" :disabled="!!c" />
            </MvFormField>
            <ScopeFields :row="fields" :disabled="effective" />
            <MvFormField :label="t('partnerCommitmentTree.field.target')" required>
                <MvInput v-model="fields.target" inputmode="numeric" />
            </MvFormField>
            <MvFormField :label="t('partnerCommitmentTree.field.mode')">
                <MvSelect v-model="fields.mode" :options="modes" :disabled="effective" />
            </MvFormField>
            <div class="header-form__period" :inert="effective">
                <MvFormField :label="t('partnerCommitmentTree.field.validFrom')" required>
                    <MvDateField v-model="fields.validFrom" />
                </MvFormField>
                <MvFormField :label="t('partnerCommitmentTree.field.validTo')" required>
                    <MvDateField v-model="fields.validTo" />
                </MvFormField>
            </div>
            <MvNotice v-if="failure" variant="error">{{ failure }}</MvNotice>
            <div class="header-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('partnerCommitmentTree.action.close')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving" :disabled="!complete">{{
                    t('partnerCommitmentTree.action.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.header-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.header-form__period {
    display: grid;
    gap: 14px;
}

.header-form__period[inert] {
    opacity: 0.7;
}

.header-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>

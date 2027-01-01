import { computed, onMounted, ref, shallowRef, type ComputedRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    EQUIPMENT_ANNEX_KIND,
    fetchContractDocuments,
    EQUIPMENT_ACT_KIND,
    issueEquipmentAnnex,
    issueEquipmentSettlementAct,
    withdrawEquipmentSettlementAct,
    type CarryOverTerms,
    type ContractDocumentRow,
    type SettlementOutcome,
} from '../api/contractDocuments';
import { equipmentDescriptionProblem } from '../api/contractEquipment';
import {
    isTemplateMissingOrUnapproved,
    printTemplateErrorMessage,
} from '../api/printTemplateErrors';

export interface SettleInput {
    annexUuid: string;
    outcome: SettlementOutcome;
    language: string;
    returnedEquipment?: string | null;
    carryOver?: CarryOverTerms | null;
}

export interface EquipmentAnnexState {
    annexes: ComputedRef<ContractDocumentRow[]>;
    acts: ComputedRef<ContractDocumentRow[]>;
    failed: Ref<boolean>;
    issuing: Ref<boolean>;
    error: Ref<string>;
    needsTemplate: Ref<boolean>;
    issue: (description: string, language: string) => Promise<boolean>;
    settle: (input: SettleInput) => Promise<boolean>;
    withdraw: (actUuid: string) => Promise<boolean>;
}

// Issued equipment annexes of one contract, newest first, and the issue of a new one (a new print is a new document).
export function useEquipmentAnnex(contractId: Ref<string>): EquipmentAnnexState {
    const { t } = useI18n();
    const documents = shallowRef<ContractDocumentRow[]>([]);
    const failed = ref(false);
    const issuing = ref(false);
    const error = ref('');
    const needsTemplate = ref(false);

    const { run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchContractDocuments(contractId.value) };
            } catch (e) {
                console.warn('[equipment-annex] issued annexes not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            documents.value = result?.value ?? [];
        },
    );
    onMounted(() => void run());

    async function guarded(work: () => Promise<void>): Promise<boolean> {
        issuing.value = true;
        error.value = '';
        needsTemplate.value = false;
        try {
            await work();
            await run();
            return true;
        } catch (e) {
            error.value = printTemplateErrorMessage(e, (key, params) => t(key, params));
            needsTemplate.value = isTemplateMissingOrUnapproved(e);
            return false;
        } finally {
            issuing.value = false;
        }
    }

    const issue = (description: string, language: string): Promise<boolean> =>
        equipmentDescriptionProblem(description)
            ? Promise.resolve(false)
            : guarded(() => issueEquipmentAnnex(contractId.value, description.trim(), language));

    const settle = (input: SettleInput): Promise<boolean> =>
        guarded(() => issueEquipmentSettlementAct(input));

    const withdraw = (actUuid: string): Promise<boolean> =>
        guarded(() => withdrawEquipmentSettlementAct(actUuid));

    const annexes = computed(() =>
        documents.value.filter(d => d.templateKind === EQUIPMENT_ANNEX_KIND),
    );
    const acts = computed(() => documents.value.filter(d => d.templateKind === EQUIPMENT_ACT_KIND));
    return { annexes, acts, failed, issuing, error, needsTemplate, issue, settle, withdraw };
}

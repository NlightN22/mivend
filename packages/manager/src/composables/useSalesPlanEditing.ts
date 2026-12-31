import { ref, type Ref } from 'vue';
import { AdminApiError } from '../api/client';
import { proposeSalesPlanLine, updateSalesPlanLines, type SalesPlanLine } from '../api/salesPlans';

export interface SalesPlanEditing {
    saving: Ref<boolean>;
    failed: Ref<boolean>;
    errorCode: Ref<string | null>;
    editAmount: (line: SalesPlanLine, minor: number) => Promise<void>;
    setAmount: (lineId: string, minor: number) => Promise<void>;
    editProposal: (line: SalesPlanLine, minor: number) => Promise<void>;
}

// A head sets the target and the counted amount together; the owner of a line only proposes.
// After each save the page reloads the open part of the tree, so remainders stay server-computed.
export function useSalesPlanEditing(
    versionId: () => string | null,
    onSaved: () => Promise<void> | void,
): SalesPlanEditing {
    const saving = ref(false);
    const failed = ref(false);
    const errorCode = ref<string | null>(null);

    async function save(write: (version: string) => Promise<void>): Promise<void> {
        const version = versionId();
        if (!version) return;
        saving.value = true;
        failed.value = false;
        errorCode.value = null;
        try {
            await write(version);
            await onSaved();
        } catch (e) {
            console.warn('[sales-plans] could not save the line:', e);
            failed.value = true;
            errorCode.value = e instanceof AdminApiError ? (e.code ?? null) : null;
        } finally {
            saving.value = false;
        }
    }

    const setAmount = (lineId: string, minor: number): Promise<void> =>
        save(version =>
            updateSalesPlanLines(version, [{ lineId, targetAmount: minor, amount: minor }]),
        );

    return {
        saving,
        failed,
        errorCode,
        editAmount: (line, minor) => setAmount(line.id, minor),
        setAmount,
        editProposal: (line, minor) =>
            save(version => proposeSalesPlanLine(version, line.id, minor)),
    };
}

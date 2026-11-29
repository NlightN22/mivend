import { ref, type Ref } from 'vue';
import {
    proposeSalesPlanLine,
    updateSalesPlanLines,
    type SalesPlanLine,
} from '../api/salesPlans';

export interface SalesPlanEditing {
    saving: Ref<boolean>;
    failed: Ref<boolean>;
    editAmount: (line: SalesPlanLine, minor: number) => Promise<void>;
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

    async function save(write: (version: string) => Promise<void>): Promise<void> {
        const version = versionId();
        if (!version) return;
        saving.value = true;
        failed.value = false;
        try {
            await write(version);
            await onSaved();
        } catch (e) {
            console.warn('[sales-plans] could not save the line:', e);
            failed.value = true;
        } finally {
            saving.value = false;
        }
    }

    return {
        saving,
        failed,
        editAmount: (line, minor) =>
            save(version =>
                updateSalesPlanLines(version, [
                    { lineId: line.id, targetAmount: minor, amount: minor },
                ]),
            ),
        editProposal: (line, minor) =>
            save(version => proposeSalesPlanLine(version, line.id, minor)),
    };
}

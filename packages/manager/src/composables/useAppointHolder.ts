import { ref, type Ref } from 'vue';
import { setStaffPositionHolder } from '../api/staffPositions';
import { territoryErrorKey } from './territoryErrors';

export interface AppointHolderState {
    target: Ref<{ id: string; name: string } | null>;
    administratorId: Ref<string>;
    missing: Ref<boolean>;
    saving: Ref<boolean>;
    error: Ref<string>;
    open: (position: { id: string; name: string }) => void;
    close: () => void;
    submit: () => Promise<void>;
}

// Appoints a person to a vacant position from today; onDone runs after a saved change.
export function useAppointHolder(onDone: () => void | Promise<void>): AppointHolderState {
    const target = ref<{ id: string; name: string } | null>(null);
    const administratorId = ref('');
    const missing = ref(false);
    const saving = ref(false);
    const error = ref('');

    function open(position: { id: string; name: string }): void {
        target.value = position;
        administratorId.value = '';
        missing.value = false;
        error.value = '';
    }

    async function submit(): Promise<void> {
        missing.value = administratorId.value === '';
        if (missing.value || !target.value) return;
        saving.value = true;
        error.value = '';
        try {
            await setStaffPositionHolder(target.value.id, administratorId.value);
            target.value = null;
            await onDone();
        } catch (e) {
            console.warn('[positions] could not appoint the holder:', e);
            error.value = territoryErrorKey(e, 'positions.appoint.failed');
        } finally {
            saving.value = false;
        }
    }

    return {
        target,
        administratorId,
        missing,
        saving,
        error,
        open,
        close: () => (target.value = null),
        submit,
    };
}

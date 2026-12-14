import { ref, watch, type Ref } from 'vue';

const PREFIX = 'form-draft';

export interface FormAutosaveOptions<F> {
    // The form as built from the server data (or empty for a new document), before any typing.
    form: Ref<F>;
    userId: () => string | null;
    slot: string;
    // Applies to a copy of the baseline the values the form fills in by itself, so they are not "unsaved".
    settle: (form: F) => void;
}

interface Stored<F> {
    base: string;
    form: F;
}

const copy = <F>(value: F): F => JSON.parse(JSON.stringify(value)) as F;

// Unsaved values live in sessionStorage only. The key ends with the user id, so logout removes it.
export function useFormAutosave<F>({ form, userId, slot, settle }: FormAutosaveOptions<F>) {
    const owner = userId();
    let currentSlot = slot;
    let baseline = copy(form.value);
    const restored = ref(false);

    // Null when the signed-in user is no longer the one who opened the form.
    const key = (): string | null =>
        owner && userId() === owner ? `${PREFIX}:${currentSlot}:${owner}` : null;

    function remove(): void {
        const name = key();
        if (!name) return;
        try {
            sessionStorage.removeItem(name);
        } catch (e) {
            console.warn('[form-draft] could not remove the draft:', e);
        }
    }

    // A draft taken from other server data than the current one is dropped, never applied over it.
    function restore(): void {
        const name = key();
        if (!name) return;
        try {
            const raw = sessionStorage.getItem(name);
            if (!raw) return;
            const stored = JSON.parse(raw) as Stored<F>;
            if (stored.base !== JSON.stringify(baseline)) return remove();
            form.value = stored.form;
            restored.value = true;
        } catch (e) {
            console.warn('[form-draft] could not restore the draft:', e);
            remove();
        }
    }

    function store(): void {
        const name = key();
        if (!name) return;
        const clean = copy(baseline);
        settle(clean);
        if (JSON.stringify(form.value) === JSON.stringify(clean)) {
            restored.value = false;
            return remove();
        }
        try {
            const value: Stored<F> = { base: JSON.stringify(baseline), form: form.value };
            sessionStorage.setItem(name, JSON.stringify(value));
        } catch (e) {
            console.warn('[form-draft] could not store the draft:', e);
        }
    }

    restore();
    watch(form, store, { deep: true, flush: 'sync' });

    // After a successful save: `saved` is the server data now, a new document moves to its own slot.
    function commit(saved: F, savedSlot: string): void {
        remove();
        currentSlot = savedSlot;
        baseline = copy(saved);
        restored.value = false;
    }

    function discard(): void {
        const clean = copy(baseline);
        settle(clean);
        form.value = clean;
        remove();
        restored.value = false;
    }

    return { restored, commit, discard };
}

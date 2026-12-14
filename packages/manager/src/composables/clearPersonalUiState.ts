// Keys follow <table-name>:<administratorId>; delete only this admin's, not localStorage.clear().
// Kept in this app, not ui-kit: its public barrel re-exports Vue SFCs, which break vitest's Node env.
export function clearPersonalUiState(administratorId: string): void {
    if (!administratorId) return;
    if (typeof localStorage !== 'undefined') removeOwnKeys(localStorage, administratorId);
    if (typeof sessionStorage !== 'undefined') removeOwnKeys(sessionStorage, administratorId);
}

function removeOwnKeys(storage: Storage, administratorId: string): void {
    const suffix = `:${administratorId}`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.endsWith(suffix)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) storage.removeItem(key);
}

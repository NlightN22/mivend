export type WorkTasksErrorKind = 'key-refused' | 'rate-limited' | 'unavailable';

export class WorkTasksError extends Error {
    constructor(readonly kind: WorkTasksErrorKind) {
        super(`approvals tasks read failed: ${kind}`);
        this.name = 'WorkTasksError';
    }
}

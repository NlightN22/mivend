export type ApprovalsErrorKind = 'not-configured' | 'timeout' | 'network';

// Messages never carry the API key or the request body.
export class ApprovalsClientError extends Error {
    constructor(
        readonly kind: ApprovalsErrorKind,
        message: string,
    ) {
        super(message);
        this.name = 'ApprovalsClientError';
    }
}

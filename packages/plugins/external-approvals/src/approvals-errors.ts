export type ApprovalsErrorKind = 'not-configured' | 'timeout' | 'network' | 'token';

// Messages never carry the secret, the token or the request body.
export class ApprovalsClientError extends Error {
    constructor(
        readonly kind: ApprovalsErrorKind,
        message: string,
    ) {
        super(message);
        this.name = 'ApprovalsClientError';
    }
}

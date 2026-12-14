import { Logger } from '@nestjs/common';

import { loggerCtx } from './types';

export const MAX_LINK_LENGTH = 1000;
export const MAX_DOCUMENT_NUMBER_LENGTH = 100;

// An absolute https link no longer than the service keeps; anything else is dropped, as the service would drop it.
export function httpsLink(base: string | undefined, path: string): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL(path, base) : null;
    if (url?.protocol === 'https:' && url.toString().length <= MAX_LINK_LENGTH) {
        return url.toString();
    }
    Logger.warn(
        'MANAGER_PUBLIC_URL is not an https URL or the link is too long: omitted',
        loggerCtx,
    );
    return undefined;
}

export const customerUrlFor = (
    base: string | undefined,
    counterpartyId: number,
): string | undefined => httpsLink(base, `/customers/${counterpartyId}`);

export function documentNumberOf(value: string | null | undefined): string | undefined {
    const number = value?.trim();
    return number && number.length <= MAX_DOCUMENT_NUMBER_LENGTH ? number : undefined;
}

export const partnerUrlFor = (base: string | undefined, partnerId: number): string | undefined =>
    httpsLink(base, `/partners/${partnerId}`);

export const contractUrlFor = (base: string | undefined, contractId: number): string | undefined =>
    httpsLink(base, `/contracts/${contractId}`);

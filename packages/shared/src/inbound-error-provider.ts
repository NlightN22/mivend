import type { RequestContext } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export interface InboundErrorRow {
    id: string;
    source: string;
    stream: string;
    entityId: string;
    status: string;
    attempts: number;
    firstFailedAt: Date | null;
    lastError: string | null;
    updatedAt: Date;
    outcome: string | null;
    outcomeReason: string | null;
    replayable: boolean;
    dismissable: boolean;
}

// A plugin that consumes inbound messages registers one to show its errors in the general inbound errors list.
// Query alias is `e` with an `e.id` column; field maps give the SQL expression of each list field.
export interface InboundErrorProvider {
    source: string;
    filterFields: Readonly<Record<string, string>>;
    sortFields: Readonly<Record<string, string>>;
    createQuery(ctx: RequestContext): SelectQueryBuilder<ObjectLiteral>;
    toRow(entity: ObjectLiteral): InboundErrorRow;
}

const providers = new Map<string, InboundErrorProvider>();

export function registerInboundErrorProvider(provider: InboundErrorProvider): void {
    providers.set(provider.source, provider);
}

export function listInboundErrorProviders(): InboundErrorProvider[] {
    return [...providers.values()];
}

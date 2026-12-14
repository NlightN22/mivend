import {
    Contract,
    ContractAmendmentService,
    ContractCommitmentService,
    ContractEditService,
} from '@mivend/plugin-counterparty';

import { PartnerCommitmentAccessService } from '../../commitment/partner-commitment-access.service';
import { PartnerCommitmentMaterializeService } from '../../commitment/partner-commitment-materialize.service';
import { PartnerCommitmentScopeService } from '../../commitment/partner-commitment-scope.service';
import { PartnerCommitmentStoreService } from '../../commitment/partner-commitment-store.service';
import { PartnerCommitmentTreeService } from '../../commitment/partner-commitment-tree.service';
import { PartnerCommitmentWarningService } from '../../commitment/partner-commitment-warning.service';
import { PartnerCommitmentService } from '../../commitment/partner-commitment.service';
import type { CounterpartyPartInput } from '../../commitment/partner-commitment.types';
import type { PartnerFixture } from './partner-fixture';

export interface CommitmentKit {
    service: PartnerCommitmentService;
    commitments: ContractCommitmentService;
    access: PartnerCommitmentAccessService;
    warnings: PartnerCommitmentWarningService;
}

export async function createCommitmentKit(f: PartnerFixture): Promise<CommitmentKit> {
    await f.dataSource.query(
        `CREATE TABLE manufacturer ("externalId" varchar, "isActive" boolean);
         CREATE TABLE collection (id serial PRIMARY KEY, "parentId" integer);
         CREATE TABLE collection_translation (slug varchar, "baseId" integer);
         INSERT INTO manufacturer VALUES ('brand-1', true), ('brand-2', true)`,
    );
    const edits = new ContractEditService(
        f.connection,
        f.counterpartyService,
        f.accessScope,
        f.numbering,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
    );
    const commitments = new ContractCommitmentService(
        f.connection,
        edits,
        f.numbering,
        new ContractAmendmentService(f.connection, f.numbering),
    );
    const access = new PartnerCommitmentAccessService(
        f.connection,
        f.read,
        f.scopes,
        f.links,
        f.counterpartyService,
    );
    const scopes = new PartnerCommitmentScopeService(f.connection, commitments);
    const service = new PartnerCommitmentService(
        f.connection,
        f.numbering,
        access,
        scopes,
        new PartnerCommitmentTreeService(f.connection, access, scopes, edits),
        new PartnerCommitmentStoreService(f.connection),
        new PartnerCommitmentMaterializeService(f.connection, commitments, edits),
    );
    const warnings = new PartnerCommitmentWarningService(f.connection, access);
    return { service, commitments, access, warnings };
}

export async function contractOf(f: PartnerFixture, counterparty: number): Promise<number> {
    const saved = await f.dataSource.getRepository(Contract).save(
        new Contract({
            number: `C${counterparty}`,
            counterpartyId: String(counterparty),
            organizationId: 'org-1',
            priceTypeId: 'pt-1',
            contractKind: 'sale',
            contractType: 'supply',
            currency: 'RUB',
            validFrom: '2027-01-01',
            validTo: '2027-12-31',
            isActive: true,
        }),
    );
    return Number(saved.id);
}

export const share = (
    side: { counterparty: number; contract: number },
    target: string,
    contractTarget = target,
): CounterpartyPartInput => ({
    counterpartyId: String(side.counterparty),
    scope: 'contract',
    target,
    contracts: [{ contractId: String(side.contract), scope: 'contract', target: contractTarget }],
});

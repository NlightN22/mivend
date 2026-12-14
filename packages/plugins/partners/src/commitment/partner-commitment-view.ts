import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import type { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import type { Coverage } from './partner-commitment-distribution';
import type { PartnerFact } from './partner-commitment-fact';

export interface ContractPartView extends PartnerCommitmentPart {
    contractId: number;
    contractName: string;
    contractNumber: string;
    contractActive: boolean;
    fact: PartnerFact;
}

export interface CounterpartyPartView extends PartnerCommitmentPart, Coverage {
    counterpartyName: string;
    linked: boolean;
    fact: PartnerFact;
    contracts: ContractPartView[];
}

export interface PartnerCommitmentTree {
    commitment: PartnerCommitment;
    partiallyVisible: boolean;
    // Null when the caller does not see every counterparty of the partner.
    distributed: string | null;
    undistributed: string | null;
    surplus: string | null;
    fact: PartnerFact;
    parts: CounterpartyPartView[];
}

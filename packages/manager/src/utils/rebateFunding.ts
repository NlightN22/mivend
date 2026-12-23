import { toDecimal } from './rebateDraft';

export interface FundingForm {
    belowFloorAllowed: boolean;
    fundingOwn: string;
    fundingSupplier: string;
}

export interface FundingSource {
    belowFloorAllowed: boolean;
    fundingOwnPercent: number | null;
    fundingSupplierPercent: number | null;
}

export interface FundingInput {
    belowFloorAllowed: boolean;
    fundingOwnPercent: number | null;
    fundingSupplierPercent: number | null;
}

export const emptyFunding = (): FundingForm => ({
    belowFloorAllowed: false,
    fundingOwn: '',
    fundingSupplier: '',
});

export const fundingFormFrom = (source: FundingSource): FundingForm => ({
    belowFloorAllowed: source.belowFloorAllowed,
    fundingOwn: source.fundingOwnPercent === null ? '' : String(source.fundingOwnPercent),
    fundingSupplier:
        source.fundingSupplierPercent === null ? '' : String(source.fundingSupplierPercent),
});

const share = (text: string): number | null | undefined => {
    if (text.trim() === '') return null;
    const value = toDecimal(text, 2);
    return value === null || value > 100 ? undefined : value;
};

// Undefined when a share cannot be read or the two shares do not make the whole; the server judges the rest.
export function fundingToInput(form: FundingForm): FundingInput | undefined {
    const own = share(form.fundingOwn);
    const supplier = share(form.fundingSupplier);
    if (own === undefined || supplier === undefined) return undefined;
    if (own !== null && supplier !== null && Math.abs(own + supplier - 100) > 1e-9)
        return undefined;
    return {
        belowFloorAllowed: form.belowFloorAllowed,
        fundingOwnPercent: own,
        fundingSupplierPercent: supplier,
    };
}

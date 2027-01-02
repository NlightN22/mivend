import {
    HIERARCHY_PARTNERS,
    PARTNER_ALPHA,
    PARTNER_EDITABLE,
    PARTNER_OVERLAP_A,
    PARTNER_OVERLAP_B,
    PARTNER_UNMANAGED,
    TERRITORY_PARTNERS,
} from '../seed-partners';
import {
    createPartner,
    linkCounterparty,
    managerId,
    partnerIdByName,
    setPartnerOwner,
} from './setup';

// Partners cannot be imported, so they are made through the Admin API after the counterparties are in.
export async function seedPartners(): Promise<void> {
    const manager = await managerId('Petr', 'Manager');
    for (const seeded of [
        PARTNER_ALPHA,
        PARTNER_OVERLAP_A,
        PARTNER_OVERLAP_B,
        PARTNER_EDITABLE,
        ...HIERARCHY_PARTNERS,
        ...Object.values(TERRITORY_PARTNERS),
    ]) {
        const [first, ...rest] = seeded.counterparties;
        const id = await createPartner(first.erpId, seeded.name, manager);
        for (const other of rest) await linkCounterparty(id, other.erpId);
    }
    const [only] = PARTNER_UNMANAGED.counterparties;
    await createPartner(only.erpId, PARTNER_UNMANAGED.name, manager);
    const id = await partnerIdByName(PARTNER_UNMANAGED.name);
    await setPartnerOwner(id, null);
}

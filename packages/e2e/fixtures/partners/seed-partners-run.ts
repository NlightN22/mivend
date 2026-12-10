import {
    PARTNER_ALPHA,
    PARTNER_EDITABLE,
    PARTNER_OVERLAP_A,
    PARTNER_OVERLAP_B,
    PARTNER_UNMANAGED,
} from '../seed-partners';
import { createPartner, linkCounterparty, managerId, partnerIdByName, setPartner } from './setup';

// Partners cannot be imported, so they are made through the Admin API after the counterparties are in.
export async function seedPartners(): Promise<void> {
    const manager = await managerId('Petr', 'Manager');
    for (const seeded of [PARTNER_ALPHA, PARTNER_OVERLAP_A, PARTNER_OVERLAP_B, PARTNER_EDITABLE]) {
        const [first, ...rest] = seeded.counterparties;
        const id = await createPartner(first.erpId, seeded.name, manager);
        for (const other of rest) await linkCounterparty(id, other.erpId);
    }
    const [only] = PARTNER_UNMANAGED.counterparties;
    await createPartner(only.erpId, PARTNER_UNMANAGED.name, manager);
    const id = await partnerIdByName(PARTNER_UNMANAGED.name);
    await setPartner(id, {
        name: PARTNER_UNMANAGED.name,
        status: 'active',
        responsibleAdministratorId: null,
    });
}

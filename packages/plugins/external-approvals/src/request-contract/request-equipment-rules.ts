type Rec = Record<string, unknown>;

const isRec = (value: unknown): value is Rec =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const present = (value: unknown): boolean => value !== undefined && value !== null;

// The outcome-dependent members and the amount against the equipment value, as the approvals service refuses them.
export function equipmentSettlementRules(body: Rec): string[] {
    const s = isRec(body.equipmentSettlement) ? body.equipmentSettlement : {};
    const equipment = isRec(s.equipment) ? s.equipment : {};
    const problems: string[] = [];
    if (typeof s.amountMinor === 'number' && s.amountMinor > Number(equipment.valueMinor)) {
        problems.push('equipmentSettlement.amountMinor exceeds equipment.valueMinor');
    }
    const carry = s.outcome === 'carry_over';
    if (carry !== present(s.carryOverCount)) {
        problems.push('equipmentSettlement.carryOverCount goes with the outcome carry_over only');
    }
    if (!carry && present(s.nextAnnexNumber)) {
        problems.push('equipmentSettlement.nextAnnexNumber goes with the outcome carry_over only');
    }
    const returned = typeof s.returnedEquipment === 'string' ? s.returnedEquipment.trim() : '';
    if (s.outcome === 'return' ? returned === '' : present(s.returnedEquipment)) {
        problems.push('equipmentSettlement.returnedEquipment goes with the outcome return only');
    }
    return problems;
}

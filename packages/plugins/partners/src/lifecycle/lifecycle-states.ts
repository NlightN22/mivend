export const PARTNER_LIFECYCLE_STATES = [
    'new',
    'active',
    'declining',
    'fading',
    'lost',
    'recovered',
] as const;
export type PartnerLifecycleStateName = (typeof PARTNER_LIFECYCLE_STATES)[number];

export interface PartnerLifecycleFacts {
    daysSinceLast: number | null;
    firstShipmentDaysAgo: number | null;
    amountCurrentMinor: number;
    amountPreviousMinor: number;
}

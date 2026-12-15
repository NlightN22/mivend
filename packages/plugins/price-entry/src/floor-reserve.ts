import { RebateReserveUnreadableError } from '@mivend/plugin-rebate';

const PPM = 1_000_000n;

// With r the highest rebate rate as a share of the sale price: floor = ceil(base / (1 - r)); the reserve is floor - base, whole minor units.
export function reserveFromBase(floorBase: number, ratePpm: number): number {
    if (ratePpm <= 0) return 0;
    if (!Number.isInteger(ratePpm) || ratePpm >= Number(PPM)) {
        throw new RebateReserveUnreadableError('rate at or above 100 percent');
    }
    const base = BigInt(floorBase);
    const keep = PPM - BigInt(ratePpm);
    const floor = (base * PPM + keep - 1n) / keep;
    return Number(floor - base);
}

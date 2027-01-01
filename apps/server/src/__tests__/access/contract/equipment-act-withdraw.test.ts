import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

const WITHDRAW = `mutation($u: String!) { withdrawEquipmentSettlementAct(actUuid: $u) }`;
const UNKNOWN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('withdraw of an equipment settlement act', () => {
    it.each(['manager-a', 'manager-b'] as ActorKey[])(
        'answers %s the same for an act that does not exist or is out of reach',
        async key => {
            const res = await admin(await staffToken(key), WITHDRAW, { u: UNKNOWN });
            expect(res.errors[0]).toMatch(/annex not found|not currently authorized/i);
        },
    );
});

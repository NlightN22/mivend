import type { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractSettingsService } from './contract-settings.service';
import { contractStatus } from './contract-term';
import { localIsoDay } from 'shared';
import type { Contract } from './entities/contract.entity';

function toView(
    contract: Contract,
    today: string,
    expiringDays: number,
    canReadCredit: boolean,
): unknown {
    const credit = canReadCredit
        ? {}
        : {
              creditLimit: null,
              effectiveCreditLimit: null,
              debtDaysLimit: null,
              controlledIndividually: null,
          };
    return {
        ...contract,
        ...credit,
        awaitingErp: contract.erpId === null,
        status: contractStatus(contract, today, expiringDays),
    };
}

export async function contractView(
    ctx: RequestContext,
    settings: ContractSettingsService,
    contract: Contract,
): Promise<unknown> {
    const canReadCredit = ctx.userHasPermissions([
        CustomPermission.ReadCounterpartyCredit.Permission,
    ]);
    return toView(contract, localIsoDay(), await settings.expiringDays(ctx), canReadCredit);
}

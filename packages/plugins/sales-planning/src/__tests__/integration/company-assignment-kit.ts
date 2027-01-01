import { SalesChannel, Territory } from '@mivend/plugin-territories';

import { f } from './company-plan-fixture';

export const territory = async (name: string, head: string): Promise<number> => {
    const channels = f.dataSource.getRepository(SalesChannel);
    const channel =
        (await channels.findOneBy({ name: 'wholesale' })) ??
        (await channels.save(new SalesChannel({ name: 'wholesale', active: true })));
    const saved = await f.dataSource.getRepository(Territory).save(
        new Territory({
            name,
            departmentErpId: 'dept-1',
            channelId: channel.id as number,
            headAdministratorId: head,
        }),
    );
    return saved.id as number;
};

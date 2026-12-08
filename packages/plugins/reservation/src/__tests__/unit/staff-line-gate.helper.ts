import { StaffLineAddChecks } from '../../staff-line-add.checks';
import { StaffLineAddGate } from '../../staff-line-add.gate';

type Registered = {
    code: string;
    evaluate: (subject: unknown) => Array<Record<string, unknown>>;
};

// A gate over the real check providers; `consequence` stands for the policy row of the add-line stage.
export function gateWith(consequence: 'block' | 'warn' | 'info' = 'block'): StaffLineAddGate {
    const providers: Registered[] = [];
    new StaffLineAddChecks({
        registerCheck: (p: Registered) => providers.push(p),
    } as never).onModuleInit();
    const checks = {
        evaluate: async (_ctx: unknown, _type: string, subject: unknown) => ({
            findings: providers.flatMap(p =>
                p.evaluate(subject).map(f => ({ ...f, checkCode: p.code, consequence })),
            ),
        }),
    };
    const accessScope = { getActorIdentity: async () => ({ roleCodes: [], branchId: null }) };
    return new StaffLineAddGate(accessScope as never, checks as never);
}

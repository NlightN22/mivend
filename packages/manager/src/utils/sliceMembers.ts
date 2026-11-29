import { currentMonth, monthOf } from './salesMonths';

export type MemberState = 'active' | 'ended' | 'notStarted';

interface Dated {
    validFrom: string;
    validTo: string | null;
}

// Members are whole months, so the state is read on months: a member ending in this month is still active in it.
export function memberState(member: Dated, now: string): MemberState {
    const today = monthOf(now);
    if (monthOf(member.validFrom) > today) return 'notStarted';
    if (member.validTo && monthOf(member.validTo) < today) return 'ended';
    return 'active';
}

export type EndMonthError = 'required' | 'beforeStart' | 'notEarlier' | 'inThePast';

// A member is ended by a month not before its start, not before this month (history is not rewritten)
// and earlier than its current end, when it has one.
export function endMonthError(
    member: Dated,
    month: string,
    now: string = currentMonth(),
): EndMonthError | null {
    if (!month) return 'required';
    if (month < monthOf(now)) return 'inThePast';
    if (month < monthOf(member.validFrom)) return 'beforeStart';
    if (member.validTo && month >= monthOf(member.validTo)) return 'notEarlier';
    return null;
}

import { UserInputError } from '@vendure/core';

export const monthBounds = (month: string): { from: string; to: string } => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new UserInputError('Invalid month');
    const [year, mon] = month.split('-').map(Number);
    const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
};

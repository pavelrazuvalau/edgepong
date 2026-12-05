import { z } from 'zod';

const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysIn = (year: number, month: number): number =>
  month === 2 ? (isLeapYear(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** Whether `s` is `YYYY-MM-DD` naming a day of the Gregorian calendar (pure arithmetic, no `Date`). */
const isCalendarDay = (s: string): boolean => {
  const parts = SHAPE.exec(s);
  if (parts === null) return false;
  const [year, month, day] = parts.slice(1).map(Number) as [number, number, number];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
};

/**
 * A calendar day, `YYYY-MM-DD` (month 1–12, a day the month has, Feb 29 only in a leap year). Valid values
 * compare as text in calendar order.
 */
export const IsoDate = z
  .string()
  .regex(SHAPE, { message: 'expected YYYY-MM-DD', abort: true })
  .refine(isCalendarDay, { message: 'not a calendar day' });
export type IsoDate = z.infer<typeof IsoDate>;

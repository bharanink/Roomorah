import type {
  BillingCycleType,
  BillingLateFeeType,
  ProrationDetails,
  ProrationMethod,
  ProrationSegment,
} from '@roomorah/shared-types';

/**
 * Pure integer-paise financial math & calendar date engine for Phase 8.
 * All monetary amounts are converted to/from integer minor units (paise = 1/100 INR)
 * via string parsing so IEEE-754 floating-point drift can never occur.
 */

export type DecimalLike = string | number | { toString(): string } | null | undefined;

/**
 * Converts a decimal string / Prisma Decimal to exact integer paise (minor units = 1/100).
 * Uses string tokenization rather than float multiplication to avoid binary precision errors.
 */
export function toPaise(value: DecimalLike): number {
  if (value === null || value === undefined) {
    return 0;
  }
  const raw = typeof value === 'string' ? value.trim() : value.toString().trim();
  if (!raw) {
    return 0;
  }
  const negative = raw.startsWith('-');
  const unsigned = negative || raw.startsWith('+') ? raw.slice(1) : raw;
  const parts = unsigned.split('.');
  const wholePart = parts[0] ? parts[0].replace(/^0+(?=\d)/, '') : '0';
  const fracRaw = parts[1] ?? '';
  const fracPadded = `${fracRaw}000`.slice(0, 3);
  const twoDigits = Number.parseInt(fracPadded.slice(0, 2), 10);
  const thirdDigit = Number.parseInt(fracPadded.slice(2, 3), 10);
  const roundedTwoDigits = thirdDigit >= 5 ? twoDigits + 1 : twoDigits;
  const wholeNum = Number.parseInt(wholePart || '0', 10);
  const total = wholeNum * 100 + roundedTwoDigits;
  return negative ? -total : total;
}

/**
 * Converts integer paise back to a canonical 2-decimal string (e.g. "8500.00").
 */
export function fromPaise(paise: number): string {
  const safe = Math.trunc(paise);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Converts a percentage string (e.g. "12.50" or "5") to integer basis points (100 bps = 1%).
 */
export function toBasisPoints(percentValue: DecimalLike): number {
  return toPaise(percentValue);
}

/**
 * Half-up integer division for non-negative or signed ratios.
 */
export function divRoundHalfUp(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  const sign = numerator < 0 ? -1 : 1;
  const absNum = Math.abs(Math.trunc(numerator));
  const q = Math.floor(absNum / denominator);
  const r = absNum % denominator;
  const rounded = r * 2 >= denominator ? q + 1 : q;
  return sign * rounded;
}

/**
 * Computes percentage of an amount in paise using integer basis points (1% = 100 bps).
 */
export function applyBasisPoints(amountPaise: number, basisPoints: number): number {
  if (basisPoints <= 0 || amountPaise <= 0) {
    return 0;
  }
  return divRoundHalfUp(amountPaise * basisPoints, 10000);
}

/**
 * Returns today's YYYY-MM-DD in Asia/Kolkata IST.
 */
export function todayIstIsoDate(now = new Date()): string {
  const istMs = now.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  return ist.toISOString().slice(0, 10);
}

/**
 * Returns exact calendar days in month (1-indexed month: 1=Jan..12=Dec), supporting leap years.
 */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function formatIsoDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } {
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-').map((n) => Number.parseInt(n, 10));
  return {
    year: y || 2026,
    month: m || 1,
    day: d || 1,
  };
}

/**
 * Inclusive calendar day count between two YYYY-MM-DD strings.
 */
export function inclusiveDaysBetween(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const e = Date.parse(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) {
    return 0;
  }
  return Math.floor((e - s) / 86_400_000) + 1;
}

export function addDaysIso(isoDate: string, days: number): string {
  const base = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  const next = new Date(base + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

export function maxIsoDate(a: string, b: string): string {
  return a.slice(0, 10) >= b.slice(0, 10) ? a.slice(0, 10) : b.slice(0, 10);
}

export function minIsoDate(a: string, b: string): string {
  return a.slice(0, 10) <= b.slice(0, 10) ? a.slice(0, 10) : b.slice(0, 10);
}

/**
 * Resolves exact period start, period end, generation date and due date
 * across calendar months, fixed monthly billing dates, month lengths, and leap years.
 */
export function resolveBillingPeriodBounds(input: {
  year: number;
  month: number; // 1..12
  cycleType: BillingCycleType;
  billingStartDay?: number;
  generationDay?: number;
  dueDay?: number;
}): {
  billingPeriodKey: string;
  periodStart: string;
  periodEnd: string;
  generationDate: string;
  dueDate: string;
} {
  const billingPeriodKey = `${String(input.year).padStart(4, '0')}-${String(input.month).padStart(2, '0')}`;
  const monthDays = daysInMonth(input.year, input.month);

  if (input.cycleType === 'calendar_month') {
    const genDay = Math.min(input.generationDay ?? 1, monthDays);
    const dueDay = Math.min(input.dueDay ?? 5, monthDays);
    return {
      billingPeriodKey,
      periodStart: formatIsoDateParts(input.year, input.month, 1),
      periodEnd: formatIsoDateParts(input.year, input.month, monthDays),
      generationDate: formatIsoDateParts(input.year, input.month, genDay),
      dueDate: formatIsoDateParts(input.year, input.month, Math.max(dueDay, genDay)),
    };
  }

  const startDay = Math.min(Math.max(input.billingStartDay ?? 1, 1), monthDays);
  const periodStart = formatIsoDateParts(input.year, input.month, startDay);

  let periodEnd: string;
  if (startDay === 1) {
    periodEnd = formatIsoDateParts(input.year, input.month, monthDays);
  } else {
    const nextMonth = input.month === 12 ? 1 : input.month + 1;
    const nextYear = input.month === 12 ? input.year + 1 : input.year;
    const nextMonthDays = daysInMonth(nextYear, nextMonth);
    const endDay = Math.min(startDay - 1, nextMonthDays);
    periodEnd = formatIsoDateParts(nextYear, nextMonth, endDay);
  }

  const genDay = Math.min(input.generationDay ?? startDay, monthDays);
  const dueOffset = Math.max((input.dueDay ?? startDay + 4) - (input.generationDay ?? startDay), 1);
  const generationDate = formatIsoDateParts(input.year, input.month, genDay);
  const dueDate = addDaysIso(generationDate, dueOffset);

  return {
    billingPeriodKey,
    periodStart,
    periodEnd,
    generationDate,
    dueDate,
  };
}

export interface RentProrationSegmentInput {
  label: string;
  startDate: string;
  endDate: string;
  monthlyRentPaise: number;
}

/**
 * Computes exact prorated rent across 1 or more non-overlapping stay/rate segments
 * using integer-paise arithmetic (supporting actual calendar days or fixed 30-day cycle).
 */
export function computeProratedRent(input: {
  periodStart: string;
  periodEnd: string;
  method: ProrationMethod;
  segments: readonly RentProrationSegmentInput[];
}): {
  proratedRentPaise: number;
  details: ProrationDetails;
} {
  const actualPeriodDays = inclusiveDaysBetween(input.periodStart, input.periodEnd);
  const totalDaysDenominator = input.method === 'fixed_30' ? 30 : Math.max(actualPeriodDays, 1);

  const segmentResults: ProrationSegment[] = [];
  let totalEligibleDays = 0;
  let totalRentPaise = 0;

  for (const seg of input.segments) {
    const clampedStart = maxIsoDate(seg.startDate, input.periodStart);
    const clampedEnd = minIsoDate(seg.endDate, input.periodEnd);
    const eligibleDays = inclusiveDaysBetween(clampedStart, clampedEnd);
    if (eligibleDays <= 0) {
      continue;
    }

    const isFullUnchangedPeriod =
      input.segments.length === 1 && eligibleDays === actualPeriodDays && actualPeriodDays > 0;

    const segAmountPaise = isFullUnchangedPeriod
      ? seg.monthlyRentPaise
      : divRoundHalfUp(
          seg.monthlyRentPaise * Math.min(eligibleDays, totalDaysDenominator),
          totalDaysDenominator,
        );

    totalEligibleDays += eligibleDays;
    totalRentPaise += segAmountPaise;

    segmentResults.push({
      label: seg.label,
      startDate: clampedStart,
      endDate: clampedEnd,
      eligibleDays,
      totalDaysInPeriod: totalDaysDenominator,
      monthlyRent: fromPaise(seg.monthlyRentPaise),
      amount: fromPaise(segAmountPaise),
    });
  }

  const isProrated =
    segmentResults.length > 1 ||
    (segmentResults.length === 1 && (segmentResults[0]?.eligibleDays ?? 0) < actualPeriodDays);

  return {
    proratedRentPaise: totalRentPaise,
    details: {
      isProrated,
      method: input.method,
      totalDaysInPeriod: totalDaysDenominator,
      eligibleDays: totalEligibleDays,
      segments: segmentResults,
    },
  };
}

/**
 * Splits an integer paise total across weights (e.g., equal weights or bed weights)
 * so the sum of individual shares equals `totalPaise` exactly down to 1 paise.
 */
export function splitAmountInPaise(totalPaise: number, weights: readonly number[]): number[] {
  if (weights.length === 0 || totalPaise <= 0) {
    return weights.map(() => 0);
  }
  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (totalWeight <= 0) {
    return weights.map(() => 0);
  }

  const shares = weights.map((w) => Math.floor((totalPaise * Math.max(0, w)) / totalWeight));
  let assigned = shares.reduce((acc, s) => acc + s, 0);
  let remainder = totalPaise - assigned;
  let idx = 0;
  while (remainder > 0) {
    if ((weights[idx] ?? 0) > 0) {
      shares[idx] = (shares[idx] ?? 0) + 1;
      remainder -= 1;
      assigned += 1;
    }
    idx = (idx + 1) % shares.length;
  }
  return shares;
}

/**
 * Computes meter consumption in hundredths (2 decimal places) and exact integer paise charge.
 */
export function computeUtilityMeterCharge(input: {
  previousReading: DecimalLike;
  currentReading: DecimalLike;
  pricePerUnit: DecimalLike;
}): {
  unitsHundredths: number;
  unitsConsumed: string;
  totalChargePaise: number;
  totalCharge: string;
} {
  const prevHundredths = toPaise(input.previousReading);
  const currHundredths = toPaise(input.currentReading);
  const unitsHundredths = currHundredths - prevHundredths;
  const pricePerUnitPaise = toPaise(input.pricePerUnit);
  // Both quantities are scaled by 100, so divide by 100 to keep exact integer paise
  const totalChargePaise =
    unitsHundredths > 0 ? divRoundHalfUp(unitsHundredths * pricePerUnitPaise, 100) : 0;

  return {
    unitsHundredths,
    unitsConsumed: fromPaise(unitsHundredths),
    totalChargePaise,
    totalCharge: fromPaise(totalChargePaise),
  };
}

/**
 * Calculates discount amount in paise bounded by organization maximum discount rules
 * and never exceeding the target base amount.
 */
export function computeBoundedDiscountPaise(input: {
  discountType: 'fixed' | 'percentage' | 'promotional' | 'owner_adjustment';
  value: DecimalLike;
  baseAmountPaise: number;
  maxDiscountPercent: DecimalLike;
  maxDiscountAmount: DecimalLike;
}): {
  discountPaise: number;
  exceedsPolicyCap: boolean;
} {
  const requestedPaise =
    input.discountType === 'percentage'
      ? applyBasisPoints(input.baseAmountPaise, toBasisPoints(input.value))
      : toPaise(input.value);

  const maxPercentPaise = applyBasisPoints(
    input.baseAmountPaise,
    toBasisPoints(input.maxDiscountPercent),
  );
  const hasMaxAmount =
    input.maxDiscountAmount !== null &&
    input.maxDiscountAmount !== undefined &&
    `${input.maxDiscountAmount}`.trim() !== '';
  const maxAmountPaise = hasMaxAmount ? toPaise(input.maxDiscountAmount) : Number.MAX_SAFE_INTEGER;
  const policyCapPaise = Math.min(maxPercentPaise, maxAmountPaise, input.baseAmountPaise);

  return {
    discountPaise: Math.min(Math.max(requestedPaise, 0), input.baseAmountPaise),
    exceedsPolicyCap: requestedPaise > policyCapPaise,
  };
}

/**
 * Computes late fee in paise for an overdue invoice according to configured policy.
 */
export function computeLateFeePaise(input: {
  feeType: BillingLateFeeType;
  feeValue: DecimalLike;
  invoiceBalancePaise: number;
  overdueDaysBeyondGrace: number;
  maxCapAmount?: DecimalLike;
}): number {
  if (
    input.feeType === 'none' ||
    input.overdueDaysBeyondGrace <= 0 ||
    input.invoiceBalancePaise <= 0
  ) {
    return 0;
  }
  const valuePaise = toPaise(input.feeValue);
  let computed = 0;
  if (input.feeType === 'fixed' || input.feeType === 'one_time') {
    computed = valuePaise;
  } else if (input.feeType === 'daily') {
    computed = valuePaise * input.overdueDaysBeyondGrace;
  } else if (input.feeType === 'percentage') {
    computed = applyBasisPoints(input.invoiceBalancePaise, toBasisPoints(input.feeValue));
  }

  if (input.maxCapAmount !== null && input.maxCapAmount !== undefined) {
    const capPaise = toPaise(input.maxCapAmount);
    if (capPaise > 0) {
      computed = Math.min(computed, capPaise);
    }
  }
  return Math.max(0, computed);
}

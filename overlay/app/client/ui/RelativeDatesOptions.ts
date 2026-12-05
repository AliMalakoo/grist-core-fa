import { IRangeBoundType, isRelativeBound } from "app/common/FilterState";
import getCurrentTime from "app/common/getCurrentTime";
import { jalaliWeekdayIndex, unixDaysToJalali } from "app/common/jalali";
import {
  CURRENT_DATE,
  diffUnit,
  formatRelBounds,
  IPeriod,
  IRelativeDateSpec,
  isEquivalentRelativeDate,
  relativeDateToUnixTimestamp,
} from "app/common/RelativeDates";

import moment from "moment-timezone";

export const DEPS = { getCurrentTime };

export interface IRelativeDateOption {
  label: string;
  value: number | IRelativeDateSpec;
}

const DEFAULT_OPTION_LIST: IRelativeDateSpec[] = [
  CURRENT_DATE, [{
    quantity: -3,
    unit: "day",
  }], [{
    quantity: -7,
    unit: "day",
  }], [{
    quantity: -30,
    unit: "day",
  }], [{
    quantity: 0,
    unit: "year",
  }], [{
    quantity: 3,
    unit: "day",
  }], [{
    quantity: 7,
    unit: "day",
  }], [{
    quantity: 30,
    unit: "day",
  }], [{
    quantity: 0,
    unit: "year",
    endOf: true,
  }]];

export function relativeDatesOptions(value: IRangeBoundType, valueFormatter: (val: any) => string, jalali = false,
): { label: string, spec: IRangeBoundType }[] {
  return (jalali ? jalaliOptions(value) : relativeDateOptionsSpec(value))
    .map(spec => ({ spec, label: formatBoundOption(spec, valueFormatter) }));
}

// Generate relative choices against Jalali boundaries, not Gregorian month/year boundaries.
function jalaliOptions(value: IRangeBoundType): IRangeBoundType[] {
  if (value === undefined) {
    return DEFAULT_OPTION_LIST.map(spec => spec.map(p => ({ ...p, calendar: "jalali" as const })));
  }
  const timestamp = isRelativeBound(value) ? relativeDateToUnixTimestamp(value) : value;
  const targetDay = Math.floor(timestamp / 86400);
  const current = now();
  const today = Math.floor(current.valueOf() / 86400000);
  const target = unixDaysToJalali(targetDay);
  const origin = unixDaysToJalali(today);
  const quantities: [IPeriod["unit"], number][] = [
    ["day", targetDay - today],
    ["week", Math.floor((targetDay - jalaliWeekdayIndex(target.jy, target.jm, target.jd) -
      today + jalaliWeekdayIndex(origin.jy, origin.jm, origin.jd)) / 7)],
    ["month", (target.jy - origin.jy) * 12 + target.jm - origin.jm],
    ["year", target.jy - origin.jy],
  ];
  const result: IRangeBoundType[] = [timestamp];
  for (const [unit, quantity] of quantities) {
    if (Math.abs(quantity) > (unit === "day" ? 90 : unit === "week" ? 4 : 12)) { continue; }
    for (const endOf of unit === "day" ? [false] : [false, true]) {
      const period: IPeriod = { unit, quantity, calendar: "jalali", ...(endOf ? { endOf } : {}) };
      const base = relativeDateToUnixTimestamp([period]);
      const offset = Math.round((timestamp - base) / 86400);
      if (unit !== "day" && Math.abs(offset) > (unit === "week" ? 6 : 31)) { continue; }
      result.push(offset ? [period, { quantity: offset, unit: "day" }] : [period]);
    }
  }
  return result;
}

// Returns a list of different relative date spec that all match passed in date value. If value is
// undefined it returns a default list of spec meant to showcase user the different flavors of
// relative date.
function relativeDateOptionsSpec(value: IRangeBoundType): IRangeBoundType[] {
  if (value === undefined) {
    return DEFAULT_OPTION_LIST;
  } else if (isRelativeBound(value)) {
    value = relativeDateToUnixTimestamp(value);
  }

  const date = moment.utc(value * 1000);
  const res: IRangeBoundType[] = [value];

  let relDate = getMatchingDoubleRelativeDate(value, { unit: "day" });
  if (Math.abs(relDate[0].quantity) <= 90) {
    res.push(relDate);
  }

  relDate = getMatchingDoubleRelativeDate(value, { unit: "week" });
  if (Math.abs(relDate[0].quantity) <= 4) {
    res.push(relDate);
  }

  // any day of the month (with longer limit for 1st day of the month)
  relDate = getMatchingDoubleRelativeDate(value, { unit: "month" });
  if (Math.abs(relDate[0].quantity) <= (date.date() === 1 ? 12  : 3)) {
    res.push(relDate);
  }

  // If date is 1st of Jan show 1st day of year options
  if (date.date() === 1 && date.month() === 0) {
    res.push(getMatchingDoubleRelativeDate(value, { unit: "year" }));
  }

  // 31st of Dec
  if (date.date() === 31 && date.month() === 11) {
    res.push(getMatchingDoubleRelativeDate(value, { unit: "year", endOf: true }));
  }

  // Last day of any month
  if (date.clone().endOf("month").date() === date.date()) {
    relDate = getMatchingDoubleRelativeDate(value, { unit: "month", endOf: true });
    if (Math.abs(relDate[0].quantity) < 12) {
      res.push(relDate);
    }
  }

  return res;
}

function now(): moment.Moment {
  const m = DEPS.getCurrentTime();
  return moment.utc([m.year(), m.month(), m.date()]);
}

// Returns a relative date spec as a sequence of one or two IPeriod that allows to match dateValue
// starting from the current date. The first period has .unit, .startOf and .endOf set according to
// passed in option.
export function getMatchingDoubleRelativeDate(
  dateValue: number,
  option: { unit: "day" | "week" | "month" | "year", endOf?: boolean },
): IPeriod[] {
  const { unit } = option;
  const date = moment.utc(dateValue * 1000);
  const dateNow = now();
  const quantity = diffUnit(date, dateNow.clone(), unit);
  const m = dateNow.clone().add(quantity, unit);
  if (option.endOf) { m.endOf(unit); m.startOf("day"); } else { m.startOf(unit); }
  const dayQuantity = diffUnit(date, m, "day");
  const res = [{ quantity, ...option }];
  // Only add a 2nd period when it is not moot.
  if (dayQuantity) { res.push({ quantity: dayQuantity, unit: "day" }); }
  return res;
}

export function formatBoundOption(bound: IRangeBoundType, valueFormatter: (val: any) => string): string {
  return isRelativeBound(bound) ? formatRelBounds(bound) : valueFormatter(bound);
}

// Update relativeDate to match the new date picked by user.
export function updateRelativeDate(relativeDate: IRelativeDateSpec, date: number): IRelativeDateSpec | number {
  const periods = Array.isArray(relativeDate) ? relativeDate : [relativeDate];

  if ([1, 2].includes(periods.length)) {
    if (periods[0].calendar === "jalali") {
      const candidates = jalaliOptions(date);
      return candidates.find(candidate => isRelativeBound(candidate) &&
        candidate[0].unit === periods[0].unit && Boolean(candidate[0].endOf) === Boolean(periods[0].endOf)) ?? date;
    }
    const { unit, endOf } = periods[0];
    const relDate = getMatchingDoubleRelativeDate(date, { unit, endOf });

    // Returns the relative date only if it is one of the suggested relative dates, otherwise
    // returns the absolute date.
    const options = relativeDateOptionsSpec(date);
    if (options.find(opt => isRelativeBound(opt) && isEquivalentRelativeDate(opt, relDate))) {
      return relDate;
    }
    return date;
  }

  throw new Error(
    `Relative date spec does only support 1 or 2 periods, got ${periods.length}!`,
  );
}

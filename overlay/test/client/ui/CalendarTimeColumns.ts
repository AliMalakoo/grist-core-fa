import {
  CalendarDate, EventContext, EventRange, MakeTZDate, secondsSinceMidnight,
} from "app/client/components/CalendarSource";

import { assert } from "chai";

// Date-like stand-in for TZDate: EventRange only needs these methods for Date columns.
const tzDate: MakeTZDate = (value: CalendarDate) => {
  const date = new Date(value.valueOf()) as any;
  date.addHours = (hours: number) => { date.setHours(date.getHours() + hours); return date; };
  return date;
};

describe("Calendar Time columns", function() {
  const ctx: EventContext = {
    startType: "Date", endType: "Date", docTz: "UTC", choiceOptions: {}, hasTimeColumns: true,
  };
  const day = new Date(Date.UTC(2026, 2, 21));
  it("combines Date and Time and uses a same-day end when no end date is mapped", function() {
    const range = new EventRange({ startDate: day, endDate: null, isAllDay: undefined,
      startTime: 36000, endTime: 41400 }, ctx, tzDate);
    assert.equal(secondsSinceMidnight(range.start), 36000);
    assert.equal(secondsSinceMidnight(range.end), 41400);
    assert.isFalse(range.isAllDay);
  });
  it("keeps date-only events all-day without Time mappings", function() {
    const range = new EventRange({ startDate: day, endDate: null, isAllDay: undefined },
      { ...ctx, hasTimeColumns: false }, tzDate);
    assert.isTrue(range.isAllDay);
  });
  it("treats midnight as a valid Time and clamps a reversed end", function() {
    const range = new EventRange({ startDate: day, endDate: null, isAllDay: undefined,
      startTime: 3600, endTime: 0 }, ctx, tzDate);
    assert.equal(range.start.valueOf(), range.end.valueOf());
  });
});

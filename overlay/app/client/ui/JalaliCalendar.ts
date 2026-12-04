/**
 * An inline Jalali (هجری شمسی) month calendar, for places that show a calendar rather than a
 * drop-down: the date filter's calendar view. app/client/ui/JalaliDatePicker.ts is the drop-down
 * one, used by the Date and DateTime cell editors.
 *
 * It shows one month at a time, always six weeks so the panel keeps its height while paging, with
 * the days of the neighbouring months faintly in the corners -- you can click them, and paging then
 * follows. Days can be marked as today, as one of the two ends of a range, and as inside it.
 *
 * The grid is a CSS grid in the document's own direction, so in a Persian document the month starts
 * on the right and the arrows swap sides by themselves; there is no second layout to keep in step.
 */
import {
  JALALI_MONTHS_FA,
  JALALI_WEEKDAYS_SHORT_FA,
  JalaliDate,
  jalaliToday,
  jalaliToUnixDays,
  jalaliWeekdayIndex,
  toPersianDigits,
  unixDaysToJalali,
} from "app/common/jalali";

import { Disposable, dom, DomContents, Observable, observable, styled } from "grainjs";

/** Days between the two ends of a highlighted range, either of which may be missing. */
export interface JalaliBounds {
  min: JalaliDate | null;
  max: JalaliDate | null;
}

export interface JalaliCalendarOptions {
  /** The day drawn as picked, if any. */
  selected?: Observable<JalaliDate | null>;
  /** The range to highlight, re-read whenever the caller's observables change. */
  bounds?: Observable<JalaliBounds>;
  /** Called with the day the user clicked. */
  onPick: (date: JalaliDate) => void;
  /** The month to open on; defaults to the selected day, then to today. */
  initial?: JalaliDate | null;
  /** Write numbers with Persian digits; on unless the caller says otherwise. */
  persianDigits?: boolean;
}

const ROWS = 6;
const COLUMNS = 7;
const CELLS = ROWS * COLUMNS;

/** The absolute day number of a Jalali date, which is what makes comparison cheap. */
export function jalaliDayNumber(j: JalaliDate): number {
  return jalaliToUnixDays(j.jy, j.jm, j.jd);
}

function sameDay(a: JalaliDate | null, b: JalaliDate | null): boolean {
  return Boolean(a && b && a.jy === b.jy && a.jm === b.jm && a.jd === b.jd);
}

export class JalaliCalendar extends Disposable {
  // The month on screen, as its first day.
  private _view: Observable<JalaliDate>;
  private _selected: Observable<JalaliDate | null>;
  private _bounds: Observable<JalaliBounds>;
  private _rtl = document.documentElement.getAttribute("dir") === "rtl";

  constructor(private _options: JalaliCalendarOptions) {
    super();
    const start = _options.initial || _options.selected?.get() || jalaliToday();
    this._view = observable<JalaliDate>({ jy: start.jy, jm: start.jm, jd: 1 });
    this._selected = _options.selected ?? observable<JalaliDate | null>(null);
    this._bounds = _options.bounds ?? observable<JalaliBounds>({ min: null, max: null });
  }

  /** Brings the given month into view, without picking anything. */
  public showMonth(date: JalaliDate) {
    this._view.set({ jy: date.jy, jm: date.jm, jd: 1 });
  }

  public getDom(): HTMLElement {
    return cssCalendar(
      dom.on("mousedown", e => e.stopPropagation()),
      this._buildHeader(),
      cssWeekRow(JALALI_WEEKDAYS_SHORT_FA.map(name => cssWeekDay(name))),
      dom.domComputed(use => this._buildGrid(use(this._view))),
    );
  }

  private get _num(): (text: string) => string {
    return this._options.persianDigits === false ? text => text : toPersianDigits;
  }

  private _buildHeader(): DomContents {
    return cssHeader(
      this._navButton(-12, "یک سال قبل", true),
      this._navButton(-1, "ماه قبل"),
      cssTitle({ type: "button", title: "برو به ماه جاری" },
        dom.text((use) => {
          const view = use(this._view);
          return `${JALALI_MONTHS_FA[view.jm - 1]} ${this._num(String(view.jy))}`;
        }),
        dom.on("click", () => this._goToToday()),
      ),
      this._navButton(1, "ماه بعد"),
      this._navButton(12, "یک سال بعد", true),
    );
  }

  // A text glyph rather than an icon: it flips with the layout, so "previous" always points at the
  // side the previous month is on.
  private _navButton(months: number, label: string, double?: boolean): DomContents {
    const forward = months > 0;
    const glyph = (forward !== this._rtl) ? "‹" : "›";
    return cssNav(
      { "type": "button", "title": label, "aria-label": label },
      cssNav.cls("-double", Boolean(double)),
      dom.text(glyph),
      dom.on("click", () => this._shiftMonths(months)),
    );
  }

  private _shiftMonths(count: number) {
    const view = this._view.get();
    const total = view.jy * 12 + (view.jm - 1) + count;
    this._view.set({ jy: Math.floor(total / 12), jm: (total % 12 + 12) % 12 + 1, jd: 1 });
  }

  // Clicking the title goes back to the month we are in now: the one thing somebody lost in a far
  // month most often wants.
  private _goToToday() {
    this.showMonth(jalaliToday());
  }

  private _buildGrid(view: JalaliDate): DomContents {
    const lead = jalaliWeekdayIndex(view.jy, view.jm, 1);
    // Absolute day number of the first cell, so stepping through the grid is plain arithmetic and
    // crosses month and year boundaries without special cases.
    const firstCell = jalaliDayNumber({ jy: view.jy, jm: view.jm, jd: 1 }) - lead;
    const cells: DomContents[] = [];
    for (let i = 0; i < CELLS; i++) {
      const cell = unixDaysToJalali(firstCell + i);
      cells.push(this._buildDay(cell, view));
    }
    return cssGrid(cells);
  }

  private _buildDay(cell: JalaliDate, view: JalaliDate): DomContents {
    const bounds = this._bounds.get();
    const selected = this._selected.get();
    const today = jalaliToday();
    const dayNumber = jalaliDayNumber(cell);
    const minNumber = bounds.min ? jalaliDayNumber(bounds.min) : null;
    const maxNumber = bounds.max ? jalaliDayNumber(bounds.max) : null;
    return cssDay({ "type": "button", "data-day": `${cell.jy}-${cell.jm}-${cell.jd}` },
      dom.text(this._num(String(cell.jd))),
      // A day outside the month is still clickable; it reads as a faded edge.
      cssDay.cls("-outside", cell.jm !== view.jm || cell.jy !== view.jy),
      cssDay.cls("-today", sameDay(cell, today)),
      cssDay.cls("-selected", sameDay(cell, selected)),
      cssDay.cls("-min", minNumber !== null && dayNumber === minNumber),
      cssDay.cls("-max", maxNumber !== null && dayNumber === maxNumber),
      cssDay.cls("-in-range", minNumber !== null && maxNumber !== null &&
      dayNumber > minNumber && dayNumber < maxNumber),
      dom.on("click", () => {
        this._selected.set(cell);
        this.showMonth(cell);
        this._options.onPick(cell);
      }),
    );
  }
}

/** Opens the calendar on `initial` (or today) and returns its element. */
export function buildJalaliCalendar(options: JalaliCalendarOptions): HTMLElement {
  return new JalaliCalendar(options).getDom();
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const cssCalendar = styled("div", `
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 2px;
  width: 266px;
  font-family: var(--grist-font-family-data, inherit);
  font-size: 13px;
  user-select: none;
`);

const cssHeader = styled("div", `
  display: flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 4px;
`);

const cssTitle = styled("button", `
  flex: 1;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  color: inherit;
  padding: 4px;
  border-radius: 3px;
  &:hover { background: var(--grist-theme-hover-bg, rgba(0, 0, 0, 0.06)); }
`);

const cssNav = styled("button", `
  border: none;
  background: none;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 3px;
  font: inherit;
  font-size: 15px;
  line-height: 18px;
  color: inherit;
  &:hover { background: var(--grist-theme-hover-bg, rgba(0, 0, 0, 0.06)); }
  &-double { opacity: 0.65; }
`);

const cssWeekRow = styled("div", `
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  text-align: center;
  font-size: 11px;
  opacity: 0.7;
  padding-bottom: 2px;
`);

const cssWeekDay = styled("div", `
  padding: 2px 0;
`);

const cssGrid = styled("div", `
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 1px;
`);

const cssDay = styled("button", `
  border: none;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  height: 26px;
  line-height: 26px;
  border-radius: 3px;
  text-align: center;
  padding: 0;
  &:hover { background: var(--grist-theme-hover-bg, rgba(0, 0, 0, 0.07)); }
  &-outside { opacity: 0.4; }
  &-today { box-shadow: inset 0 0 0 1px var(--grist-theme-date-picker-today-bg, #f1a417); }
  &-in-range { background: var(--grist-theme-date-picker-range-bg, rgba(40, 96, 144, 0.14)); border-radius: 0; }
  &-min, &-max {
    background: var(--grist-theme-date-picker-selected-bg, #286090);
    color: var(--grist-theme-date-picker-selected-fg, #fff);
    &:hover { background: var(--grist-theme-date-picker-selected-bg, #286090); }
  }
`);

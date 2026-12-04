import { CALENDAR_NAME, CalendarDate } from "app/client/components/CalendarSource";
import { loadToastUICalendar, ToastUICalendarModule } from "app/client/lib/imports";
import { detectCurrentLang, makeT } from "app/client/lib/localization";
import { theme } from "app/client/ui2018/cssVars";
import {
  gregorianToJalali,
  JALALI_MONTHS_FA,
  JALALI_WEEKDAYS_FA,
  JalaliDate,
  jalaliMonthLength,
  jalaliToday,
  jalaliToGregorian,
  jalaliWeekdayIndex,
  shouldUseJalali,
  toPersianDigits,
} from "app/common/jalali";
import { ColumnsToMap } from "app/plugin/CustomSectionAPI";

import { Disposable, makeTestId, styled } from "grainjs";

import type Calendar from "@toast-ui/calendar";
import type { EventObject, Options, TZDate } from "@toast-ui/calendar";

const t = makeT("CalendarWrapper");
// Same prefix CalendarView uses, so tests reach the whole widget through one namespace.
const testId = makeTestId("test-calendar-");

export type Perspective = "day" | "week" | "month";
export const PERSPECTIVES: Perspective[] = ["day", "week", "month"];

/**
 * What CalendarWrapper asks Grist to do. The calendar knows only row ids and dates. Everything that
 * needs a document (is this editable, where is the cursor, write this row) goes through here.
 * CalendarView implements it.
 */
export interface CalendarHost extends Disposable {
  // True when the section can't be edited (readonly doc, or a link target).
  isReadOnly(): boolean;
  onSelect(rowId: number): void;
  // Double-click on an event: open its Record Card.
  onOpen(rowId: number): void;
  // Drag over an empty range: create a row, and return its id (or null).
  onCreate(start: TZDate, end: TZDate, isAllDay: boolean): Promise<number | null>;
  // Drag or resize of an event: write the changed fields back.
  onUpdate(rowId: number, changes: Partial<EventObject>): void;
  onDelete(rowId: number): void;
  // The grid now shows a different date range, so the host can draw what belongs in it.
  onNavigate(): void;
  // The grid now shows the same days under different cells (a Jalali month, or a view change), so
  // nothing drawn before can be reused: throw everything away and draw the range again.
  onRebuild?(): void;
}

/**
 * The Toast UI Calendar, wrapped. Holds the TUI theme, the selection accent, navigation and the
 * timezone helpers, all carried over from the old bundled calendar widget (grist-widget repo,
 * calendar/page.js). It knows nothing about Grist and only reports row ids back through
 * CalendarHost.
 *
 * It draws what it is told to draw and never decides what belongs on the grid; that is worked out
 * on the Grist side, where the dates live (see CalendarRenderer). Column mapping, reading rows,
 * writing user actions and cursor linking live in CalendarView, which owns an instance of this.
 *
 * Dropped from the old widget: TUI's form and detail popups with their key handling, the i18next
 * translation code, and a `mouseup` fix for stuck drags that relied on TUI v1 internals.
 */
export class CalendarWrapper extends Disposable {
  /**
   * Loads the TUI module (imports.js keeps one copy) and builds the calendar inside `container`.
   * Returns null if the host was disposed while the module was still loading. Named `load` rather
   * than `create` because grainjs Disposable already has a static `create` with another signature.
   */
  public static async load(
    host: CalendarHost, container: HTMLElement, titleDom: HTMLElement, perspective: Perspective,
  ): Promise<CalendarWrapper | null> {
    const { Calendar: Ctor, TZDate: TZDateCtor } = await loadToastUICalendar();
    if (host.isDisposed()) { return null; }
    return new CalendarWrapper(Ctor, TZDateCtor, container, titleDom, host, perspective);
  }

  private _calendar: Calendar;

  // The row drawn with the selection accent, if any. TUI has no idea of a selected event and
  // redrawing one would drop the accent, so every draw puts it back from here.
  private _selectedId: number | null = null;

  // Our own labels for the drag selection, one per selected column, reused between frames. They
  // live on document.body, and _syncSelectionOverlay keeps them in place.
  private _selectionLabels: HTMLElement[] = [];

  // Hour-label format and grid start day follow the browser locale.
  private _timeFormat: TimeFormat = getLocaleTimeFormat();
  // The last all-day-only value we sent to TUI, so we only call setOptions when it really changes.
  private _appliedAllDayOnly: boolean | null = null;

  // How many events each day of Day/Week could not show, keyed as in CalendarRenderer's dayKey.
  // Kept because TUI redraws the headers these are written into; see _paintHiddenCounts.
  private _hiddenPerDay = new Map<string, number>();

  // Whether dates are written in the Jalali calendar, and whether the interface reads right to
  // left. Both are decided once, from the interface language and the document direction; a change
  // of language reloads the page, so nothing here has to follow one.
  private _jalali = shouldUseJalali(null);
  private _rtl = isRtlDocument();
  private _weekStartIndex = weekStartToIndex(getLocaleWeekStart());

  // The Jalali month the grid is showing, and the Gregorian surface its cells are carved from.
  // Null in Day and Week, where the dates on the grid are the real ones.
  private _monthGrid: JalaliMonthGrid | null = null;
  private _surfaceMonth: Date | null = null;
  // The day the grid is looking at, as a real date. In Month this is what the Jalali month is
  // derived from, everywhere else it is simply TUI's own date.
  private _focusDate: Date = new Date();

  private constructor(
    Ctor: ToastUICalendarModule["Calendar"],
    private _tzDateCtor: ToastUICalendarModule["TZDate"],
    private _container: HTMLElement,
    private _titleDom: HTMLElement,
    private _host: CalendarHost,
    perspective: Perspective,
  ) {
    super();
    const startDayOfWeek = this._weekStartIndex;
    this._surfaceMonth = findSixWeekMonth(startDayOfWeek);
    this._focusDate = startOfDay(new Date());
    this._monthGrid = this._buildMonthGrid(this._focusDate);
    this._calendar = new Ctor(this._container, {
      week: { taskView: false, startDayOfWeek },
      month: { startDayOfWeek },
      usageStatistics: false,   // never phone home to Google Analytics
      defaultView: perspective,
      isReadOnly: this._host.isReadOnly(),
      theme: this._calendarTheme(),
      useFormPopup: false,      // we never use TUI's create/edit form; see the selectDateTime handler
      useDetailPopup: false,    // we open Grist's Record Card on double-click instead
      // Double-click an empty cell to create an event. With useFormPopup off, TUI emits
      // selectDateTime directly (no popup): we add the Grist row for the dragged range and open
      // Grist's Record Card on it. Double-click an existing event also opens the Record Card.
      gridSelection: { enableDblClick: true, enableClick: false },
      template: this._timeTemplates(),
      calendars: [{
        id: CALENDAR_NAME,
        // Never shown: we use a single calendar, and TUI's popups (which would display this) are
        // both off. TUI requires the field, so it stays untranslated.
        name: CALENDAR_NAME,
        backgroundColor: theme.inputReadonlyBorder.toString(),
        borderColor: theme.inputReadonlyBorder.toString(),
      }],
    });
    this._wireEvents();
    // Month draws a Jalali month on a Gregorian surface; put TUI on that surface before it renders
    // anything, so the first frame is already the right shape.
    this._syncSurface();
    this.onDispose(() => {
      this._calendar.destroy();
      this._clearSelectionOverlay();
    });
  }

  // Wraps a date in TUI's TZDate, which adds the timezone helpers plain Date lacks.
  public tzDate(date: CalendarDate): TZDate {
    return new this._tzDateCtor(date) as unknown as TZDate;
  }

  public getViewName(): string { return this._calendar.getViewName(); }

  /**
   * True when the caller should limit how many events it draws per day. Month folds whatever does
   * not fit a cell into its own "+N more" and needs every event, or that number would be wrong.
   * Day and Week have no such fold for timed events and would draw all of them.
   */
  public capsEventsPerDay(): boolean { return this._calendar.getViewName() !== "month"; }

  public getDate(): TZDate {
    // In Month the grid holds a Jalali month drawn on a Gregorian surface, so TUI's own date is
    // the surface's, which says nothing about what the user is looking at. Report the day the grid
    // is really on; the host formats it and asks it for the visible range.
    return this.tzDate(this._isJalaliMonth() ? this._monthStartDate() : this._calendar.getDate().toDate());
  }

  // TUI takes a plain Date here as happily as a TZDate; its typings just name the wider union.
  public setDate(date: Date | TZDate) {
    const real = date instanceof Date ? date : date.toDate();
    this._focusDate = real;
    if (this._isJalaliMonth()) {
      // The month on screen changes, but the surface does not: its cells are relabelled instead.
      const previous = this._monthGrid;
      const next = this._buildMonthGrid(real);
      this._monthGrid = next;
      this._syncSurface();
      // A different month means every cell stands for a different day, so what is drawn no longer
      // matches what the grid shows; ask for it again.
      if (!previous || previous.jy !== next.jy || previous.jm !== next.jm) {
        this._host.onRebuild?.();
      }
      return;
    }
    this._calendar.setDate(date);
  }

  /**
   * The date range the grid currently shows, in milliseconds, with both ends included.
   *
   * TUI gives the range as whole days, so the end is stretched to the last millisecond of its day;
   * otherwise an event later in that day would count as out of view. We stretch a copy, because TUI
   * may hand back its own range-end object, and changing that would push the window forward on
   * every call.
   *
   * In Month with the Jalali calendar the cells are relabelled rather than moved, so the range TUI
   * reports (the surface's own month) is not the range on screen; the Jalali month is.
   */
  public getVisibleRange(): { fromMs: number; toMs: number } {
    if (this._isJalaliMonth() && this._monthGrid) {
      const from = this._monthStartDate();
      const to = addDays(from, this._monthGrid.length - 1);
      to.setHours(23, 59, 59, 999);
      return { fromMs: from.getTime(), toMs: to.getTime() };
    }
    const end = this._calendar.getDateRangeEnd().toDate();
    end.setHours(23, 59, 59, 999);
    return { fromMs: this._calendar.getDateRangeStart().getTime(), toMs: end.getTime() };
  }

  public render() { this._calendar.render(); }

  public setTheme() { this._calendar.setTheme(this._calendarTheme()); }

  public setReadOnly(isReadOnly: boolean) { this._calendar.setOptions({ isReadOnly }); }

  public changeView(view: Perspective) {
    this._calendar.changeView(view);
    // Month and Week number their cells differently, so everything drawn under the old view has to
    // be drawn again under the new one; asking for a rebuild does that, and the visible range
    // reported by the new view decides what belongs on it.
    if (this._jalali) {
      if (view === "month") {
        this._monthGrid = this._buildMonthGrid(this._focusDate);
        this._syncSurface();
      } else {
        // Leaving Month: TUI has been sitting on the surface month, which is not the month the
        // user was looking at. Take it to the day they were on, so Week starts from there.
        this._monthGrid = null;
        this._calendar.setDate(this._focusDate);
      }
      this._host.onRebuild?.();
    }
    this.updateUIAfterNavigation();
  }

  // One method rather than three, because TUI's prev/next/today take no arguments and differ only
  // by name.
  public go(method: "prev" | "next" | "today") {
    if (this._isJalaliMonth()) {
      // A Jalali month neither starts nor ends where the Gregorian one does, so stepping by a
      // Gregorian month would skip or repeat days. Move a whole Jalali month instead.
      const current = this._monthGrid ?? this._buildMonthGrid(this._focusDate);
      let { jy, jm } = current;
      if (method === "today") {
        const t = jalaliToday();
        jy = t.jy;
        jm = t.jm;
      } else {
        jm += method === "next" ? 1 : -1;
        if (jm > 12) { jm = 1; jy += 1; }
        if (jm < 1) { jm = 12; jy -= 1; }
      }
      this._focusDate = this._monthStartDate({ jy, jm });
      this._monthGrid = this._buildMonthGrid(this._focusDate);
      this._syncSurface();
      // The rows the grid shows have moved, and so has the cell every row would be drawn in, so the
      // host has to draw them again from scratch rather than diff them against what is up already.
      this._host.onRebuild?.();
      this.updateUIAfterNavigation();
      return;
    }
    this._calendar[method]();
    this._focusDate = this._calendar.getDate().toDate();
    this.updateUIAfterNavigation();
  }

  public updateUIAfterNavigation() {
    this.updateTitle();
    // The host draws whatever entered the new range, so the accent goes on afterwards. It has to be
    // painted again even for an event that stayed on screen: month view accents a single-day event
    // through its fill, while day and week views use its border.
    this._host.onNavigate();
    this._repaintSelected();
  }

  // When the mapped columns have no time-of-day, hide the Day/Week hour grid (eventView: ['allday'])
  // so timeless rows read as a task list instead of bars above an empty 24-hour grid.
  public setAllDayOnly(allDayOnly: boolean) {
    if (allDayOnly === this._appliedAllDayOnly) { return; }
    this._appliedAllDayOnly = allDayOnly;
    this._calendar.setOptions({ week: { eventView: allDayOnly ? ["allday"] : true } });
  }

  /**
   * Puts events on the grid. One call for a whole batch, so TUI re-renders once rather than once
   * per event. The caller has already narrowed the list to what fits on the grid.
   */
  public createEvents(events: EventObject[]) {
    this._calendar.createEvents(events.map(event => this._toTui(event)));
    this._repaintSelected();
  }

  public updateEvent(rowId: number, event: EventObject) {
    this._calendar.updateEvent(String(rowId), CALENDAR_NAME, this._toTui(event));
    this._repaintSelected();
  }

  public deleteEvent(rowId: number) {
    this._calendar.deleteEvent(String(rowId), CALENDAR_NAME);
  }

  public clearEvents() {
    this._calendar.clear();
  }

  // One drawn event, or null when that row is not on the grid right now. The dates come back in the
  // document's own terms, not as the cells TUI drew them in, so callers can compare them with what
  // they asked to draw.
  public getEvent(rowId: number) {
    const event = this._calendar.getEvent(String(rowId), CALENDAR_NAME);
    return event ? this._fromTui(event) : event;
  }

  /**
   * Marks one row as the selected one, or none when given null. The accent outlives redraws: any
   * draw paints it again, since drawing replaces the event inside TUI and would otherwise lose it.
   */
  public setSelected(rowId: number | null) {
    if (rowId === this._selectedId) { return; }
    const previous = this._selectedId;
    this._selectedId = rowId;
    if (previous !== null) { this._paint(previous, false); }
    this._repaintSelected();
  }

  /**
   * Says, under each day of Day/Week, how many of its events were left off the grid. Month needs
   * nothing here because TUI writes its own "+N more". Keyed by `dayKey` from CalendarRenderer.
   *
   * Written straight to the DOM rather than through a TUI template, because changing a template
   * means setOptions, which re-renders the whole grid: the cost the cap exists to avoid. The nodes
   * are TUI's, so a redraw wipes these labels, and every redraw calls this again.
   */
  public setHiddenCounts(hiddenPerDay: Map<string, number>) {
    this._hiddenPerDay = hiddenPerDay;
    this._paintHiddenCounts();
  }

  // Title shown in the toolbar above the calendar grid.
  // - day view: a full date (e.g. "Wed, 9 Aug 2023").
  // - week view: the visible date range (e.g. "6 - 12 Aug 2023", or "30 Jul - 5 Aug 2023" when
  //   the week straddles a month boundary).
  // - month view: month + year.
  // TUI doesn't expose its own header text, but it does expose getDate / getDateRange* which give
  // us enough to derive these formats consistently.
  public updateTitle() {
    const cal = this._calendar;
    const view = cal.getViewName();
    if (this._jalali) {
      this._titleDom.textContent = this._jalaliTitle(view);
      return;
    }
    const current = cal.getDate().toDate();
    let title: string;
    if (view === "day") {
      title = current.toLocaleDateString(getTitleLocale(), {
        weekday: "short", day: "numeric", month: "short", year: "numeric",
      });
    } else if (view === "week") {
      const start = cal.getDateRangeStart().toDate();
      const end = cal.getDateRangeEnd().toDate();
      const sameYear = start.getFullYear() === end.getFullYear();
      const sameMonth = sameYear && start.getMonth() === end.getMonth();
      const startFmt: Intl.DateTimeFormatOptions = sameMonth ?
        { day: "numeric" } :
        (sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
      const endFmt: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
      title = `${start.toLocaleDateString(getTitleLocale(), startFmt)} - ` +
        `${end.toLocaleDateString(getTitleLocale(), endFmt)}`;
    } else {
      title = current.toLocaleDateString(getTitleLocale(), { month: "long", year: "numeric" });
    }
    this._titleDom.textContent = title;
  }

  // -------------------------------------------------------------------------
  // Jalali dates and the right-to-left grid, inside the class
  // -------------------------------------------------------------------------

  /** True when the grid is showing a Jalali month on TUI's month surface. */
  private _isJalaliMonth(): boolean {
    return this._jalali && this._calendar.getViewName() === "month";
  }

  /** Local midnight on the 1st of the Jalali month the grid is showing (or of `month`). */
  private _monthStartDate(month?: { jy: number, jm: number }): Date {
    const j = month ?? this._monthGrid ?? this._buildMonthGrid(this._focusDate);
    const g = jalaliToGregorian(j.jy, j.jm, 1);
    return new Date(g.gy, g.gm - 1, g.gd);
  }

  /** The surface for the Jalali month that `date` belongs to. */
  private _buildMonthGrid(date: Date): JalaliMonthGrid {
    const j = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
    return new JalaliMonthGrid(j.jy, j.jm, this._surfaceStart(), this._weekStartIndex, this._rtl);
  }

  // Where the surface's 42 cells begin: the start of the week holding the surface month's 1st.
  private _surfaceStart(): Date {
    const month = this._surfaceMonth ?? findSixWeekMonth(this._weekStartIndex);
    const lead = (month.getDay() - this._weekStartIndex + 7) % 7;
    return addDays(startOfDay(month), -lead);
  }

  // Points TUI at the surface month, and reapplies the templates: they are what relabels its cells
  // as the Jalali month being shown, and they read this wrapper's current grid.
  private _syncSurface() {
    if (!this._isJalaliMonth()) { return; }
    const surface = this._surfaceMonth;
    if (!surface) { return; }
    const current = startOfDay(this._calendar.getDate().toDate());
    if (daysBetween(current, surface) !== 0) { this._calendar.setDate(surface); }
  }

  /**
   * A date in the terms TUI draws in.
   *
   * Month: the surface cell that holds that day of the Jalali month. Week: the cell of the same
   * seven-day window, mirrored when the interface reads right to left. Day: unchanged, since a
   * single column has nothing to mirror against.
   */
  private _tuiDate(date: Date): Date {
    const grid = this._monthGrid;
    if (this._isJalaliMonth() && grid) {
      const j = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
      if (!grid.contains(j)) {
        // An event that starts before the month or ends after it is still drawn (the host hands
        // over everything that overlaps it), so pin its ends to the first and last day rather than
        // to a date the surface does not have.
        const before = startOfDay(date).getTime() < this._monthStartDate().getTime();
        return grid.tuiDateOf(before ? 1 : grid.length, date) ?? date;
      }
      return grid.tuiDateOf(j.jd, date) ?? date;
    }
    if (this._rtl && this._calendar.getViewName() === "week") {
      const offset = (date.getDay() - this._weekStartIndex + 7) % 7;
      return addDays(date, (6 - offset) - offset);
    }
    return date;
  }

  /**
   * A dragged range in real dates, earliest first. Mirroring turns a range the user dragged
   * right-to-left into cells in the opposite order, so the two ends are put back in order here.
   */
  private _realSpan(start: Date, end: Date): [Date, Date] {
    const a = this._realDate(toDate(start) ?? new Date());
    const b = this._realDate(toDate(end) ?? new Date());
    return a.getTime() <= b.getTime() ? [a, b] : [b, a];
  }

  /** The inverse of _tuiDate: the real date a cell of the grid stands for. */
  private _realDate(date: Date): Date {
    const grid = this._monthGrid;
    if (this._isJalaliMonth() && grid) {
      const day = grid.dayOf(date);
      if (!day) { return date; }
      const g = jalaliToGregorian(grid.jy, grid.jm, day);
      return withTimeOf(new Date(g.gy, g.gm - 1, g.gd), date);
    }
    if (this._rtl && this._calendar.getViewName() === "week") {
      const offset = (date.getDay() - this._weekStartIndex + 7) % 7;
      return addDays(date, (6 - offset) - offset);
    }
    return date;
  }

  /**
   * An event as TUI should draw it.
   *
   * When the cells are mirrored, a span that runs Monday to Wednesday occupies the cells of
   * Wednesday to Monday, so the two ends swap: the earlier *cell* keeps the earlier of the two
   * days and start stays before end, which is what TUI needs to draw one bar over both.
   */
  private _toTui(event: EventObject): EventObject {
    const start = toDate(event.start);
    if (!start) { return event; }
    const end = toDate(event.end) ?? start;
    const a = this._tuiDate(start);
    const b = this._tuiDate(end);
    const [from, to] = a.getTime() <= b.getTime() ? [a, b] : [b, a];
    return { ...event, start: this.tzDate(from), end: this.tzDate(to) } as EventObject;
  }

  /** An event as the document sees it, undoing _toTui on both ends. */
  private _fromTui(event: EventObject): EventObject {
    const start = toDate(event.start);
    if (!start) { return event; }
    const end = toDate(event.end);
    return {
      ...event,
      start: this.tzDate(this._realDate(start)),
      end: end ? this.tzDate(this._realDate(end)) : event.end,
    } as EventObject;
  }

  // The toolbar title, written in the Jalali calendar: the month and year in Month, the range of
  // days in Week, the whole date in Day.
  private _jalaliTitle(view: string): string {
    const fa = (n: number) => toPersianDigits(String(n));
    const monthName = (j: { jm: number }) => JALALI_MONTHS_FA[j.jm - 1];
    if (view === "month" && this._monthGrid) {
      return `${monthName(this._monthGrid)} ${fa(this._monthGrid.jy)}`;
    }
    if (view === "week") {
      // Both ends come from TUI's own week, which holds the right seven days whether or not the
      // columns are mirrored; only their order on screen differs.
      const start = startOfDay(this._calendar.getDateRangeStart().toDate());
      const end = addDays(start, 6);
      const js = gregorianToJalali(start.getFullYear(), start.getMonth() + 1, start.getDate());
      const je = gregorianToJalali(end.getFullYear(), end.getMonth() + 1, end.getDate());
      if (js.jy === je.jy && js.jm === je.jm) {
        return `${fa(js.jd)} – ${fa(je.jd)} ${monthName(je)} ${fa(je.jy)}`;
      }
      if (js.jy === je.jy) {
        return `${fa(js.jd)} ${monthName(js)} – ${fa(je.jd)} ${monthName(je)} ${fa(je.jy)}`;
      }
      return `${fa(js.jd)} ${monthName(js)} ${fa(js.jy)} – ` +
        `${fa(je.jd)} ${monthName(je)} ${fa(je.jy)}`;
    }
    const day = startOfDay(this._calendar.getDate().toDate());
    const j = gregorianToJalali(day.getFullYear(), day.getMonth() + 1, day.getDate());
    return `${JALALI_WEEKDAYS_FA[jalaliWeekdayIndex(j.jy, j.jm, j.jd)]} ` +
      `${fa(j.jd)} ${monthName(j)} ${fa(j.jy)}`;
  }

  // Paints (or unpaints) an event with the primary color. The accent is normally the left border,
  // but a single-day month event has none (dot or filled bar), so there we tint the fill.
  // Passing the full color set in one updateEvent is what makes TUI repaint; a lone change does not.
  // `color` (the text shade) is restored too, so an event keeps readable text after deselection.
  private _paint(rowId: number, selected: boolean) {
    const event = this.getEvent(rowId);
    if (!event) { return; }
    const base = event.raw?.backgroundColor ?? theme.inputReadonlyBorder.toString();
    const baseColor = event.raw?.color ?? theme.text.toString();
    const accent = theme.controlPrimaryBg.toString();
    // Which property carries the accent: the fill (backgroundColor) for a single-day month event,
    // else the left border. Start from the base for both so the previous highlight is cleared.
    const useFill = this._isSingleDayInMonthView(event);
    this._calendar.updateEvent(String(rowId), CALENDAR_NAME, {
      borderColor: selected && !useFill ? accent : base,
      backgroundColor: selected && useFill ? accent : base,
      color: baseColor,
    });
  }

  // Paints the accent onto the selected event again. Safe to call after any draw: it does nothing
  // when no row is selected, and nothing when the selected row is not on the grid.
  private _repaintSelected() {
    if (this._selectedId !== null) { this._paint(this._selectedId, true); }
  }

  private _wireEvents() {
    const cal = this._calendar;

    cal.on("clickEvent", ({ event }) => {
      const rowId = Number(event.id);
      if (!rowId || Number.isNaN(rowId)) { return; }
      this._host.onSelect(rowId);
    });

    // Double-click opens the Record Card. TUI doesn't emit a double-click event for an event item,
    // and a native double-click only produces a single TUI clickEvent, so we can't synthesize one
    // from two clickEvents. Instead we listen for the native DOM dblclick, which does reach the
    // grid, and resolve the event from the clicked element's data-event-id.
    this._container.addEventListener("dblclick", (ev) => {
      const eventEl = (ev.target as HTMLElement | null)?.closest("[data-event-id]");
      const rowId = eventEl && Number(eventEl.getAttribute("data-event-id"));
      if (!rowId || Number.isNaN(rowId)) { return; }
      // Double-click landed on an event, not an empty cell: open the Record Card for its row.
      this._host.onSelect(rowId);
      this._host.onOpen(rowId);
    });

    // Drag on empty grid space to create: add the Grist row for the dragged range, then open
    // Grist's Record Card on it (the same editor double-clicking an event opens) so the user fills
    // in the rest. Only the create path opens the card; drag/resize of an existing event doesn't.
    // With the form popup off, TUI fires `selectDateTime` (not `beforeCreateEvent`, which only comes
    // from that popup's Save button) when a grid drag completes; it carries the dragged start/end
    // and all-day flag, which is all we need to seed the new row.
    cal.on("selectDateTime", async ({ start, end, isAllday }) => {
      // The dragged cells are TUI's, which in a Jalali month are cells of the surface and in a
      // right-to-left week are mirrored; turn them back into the days the user actually pointed at
      // before writing anything to the document.
      const [realStart, realEnd] = this._realSpan(start, end);
      // selectDateTime hands back plain Dates; makeGristDateTime needs a TZDate (it calls .tz()),
      // so wrap them the same way _getAdjustedDate does.
      const rowId = await this._host.onCreate(this.tzDate(realStart), this.tzDate(realEnd), isAllday);
      // We waited for AddRecord, so the section may be disposed (and `cal` destroyed) by now.
      // Stop here before we touch the calendar, so we don't call into a store that is already gone.
      if (this.isDisposed()) { return; }
      cal.clearGridSelections();
      if (rowId) { this._host.onOpen(rowId); }
    });
    cal.on("beforeUpdateEvent", ({ event, changes }) => {
      // A drag or a resize reports the new dates in TUI's cells: convert them back, or the row
      // would be written with the day of the cell instead of the day the user dropped it on.
      const real: Partial<EventObject> = { ...changes };
      if (changes.start !== undefined) { real.start = this.tzDate(this._realDate(toDate(changes.start)!)); }
      if (changes.end !== undefined) { real.end = this.tzDate(this._realDate(toDate(changes.end)!)); }
      this._host.onUpdate(Number(event.id), real);
    });
    cal.on("beforeDeleteEvent", event => this._host.onDelete(Number(event.id)));

    // Clear leftover grid selections, mirroring the upstream workaround for nhn/tui.calendar#1300.
    // The old widget also called v1's `cancelDrag()` for a bug where a too-fast mouseup left a drag
    // stuck. TUI v2 removed that method and exposes no drag state at all, so there is nothing to
    // call; this mousedown handler is the whole workaround now. If a stuck drag ever shows up
    // (most likely on touch), it needs reporting upstream rather than a reach into TUI's internals.
    this._container.addEventListener("mousedown", () => cal.clearGridSelections());

    // Redraw our drag-selection overlay whenever the grid changes. The drag guide label is the only
    // time label that TUI builds by itself (as plain 24-hour text, "14:00 - 16:30"), and it offers
    // no template for it. Preact draws that label again on every frame of the drag, so editing its
    // text does not work: Preact would just overwrite it. Instead we hide the label
    // (see cssCalendarContainer) and draw our own here. We also watch characterData, so we
    // react when only the label text changes while the drag grows.
    const observer = new MutationObserver(() => {
      this._maybeSyncSelectionOverlay();
      // TUI owns the day headers and redraws them whenever the grid changes, taking our hidden-event
      // counts with them. They are cheap to write and there are at most seven, so put them back on
      // every mutation rather than trying to work out which redraw dropped them.
      this._paintHiddenCounts();
    });
    // childList+subtree catches the selection box appearing/disappearing; characterData catches the
    // label's raw time changing in place as the drag extends (a text-only update wouldn't fire the
    // other two). All three keep _syncSelectionOverlay in step with TUI's own render.
    observer.observe(this._container, { childList: true, subtree: true, characterData: true });
    // Scrolling the time grid moves TUI's selection box without mutating the DOM, so the mutation
    // observer would not fire, and our overlay would drift away from the box. Re-sync on scroll too
    // (capture phase, since the scroll happens on an inner grid element, not on the container).
    const onScroll = () => this._maybeSyncSelectionOverlay();
    this._container.addEventListener("scroll", onScroll, true);
    this.onDispose(() => {
      observer.disconnect();
      this._container.removeEventListener("scroll", onScroll, true);
    });
  }

  // TUI theme, expressed in terms of Grist theme CSS variables so it follows light/dark mode.
  //
  // Uses the typed `theme` object rather than raw "var(--grist-theme-*)" strings, so a renamed
  // variable is a compile error rather than a silently unstyled calendar.
  private _calendarTheme(): CalendarThemeOption {
    const border = `1px solid ${theme.tableBodyBorder}`;
    const textColor = theme.text.toString();
    return {
      common: {
        backgroundColor: theme.mainPanelBg.toString(),
        border,
        holiday: { color: textColor },
        saturday: { color: textColor },
        dayName: { color: textColor },
        today: { color: textColor },
        gridSelection: {
          backgroundColor: theme.selection.toString(),
          border: `1px solid ${theme.selection}`,
        },
      },
      week: {
        dayName: { borderTop: border, borderBottom: border },
        timeGrid: { borderRight: border },
        timeGridLeft: { borderRight: border },
        dayGrid: { borderRight: border },
        dayGridLeft: { borderRight: border },
        timeGridHourLine: { borderBottom: border },
        nowIndicatorLabel: { color: theme.accentText.toString() },
        pastTime: { color: textColor },
        futureTime: { color: textColor },
        today: { color: textColor, backgroundColor: "inherit" },
      },
      month: {
        dayName: { backgroundColor: "inherit" },
        dayExceptThisMonth: { color: textColor },
        holidayExceptThisMonth: { color: textColor },
      },
    };
  }

  // Hour-axis and now-indicator templates, in the locale's 12h/24h format. TUI's axis and
  // now-indicator default to different styles ("03 pm" vs "15:44"); format both with one helper so
  // they agree. The drag-selection label can't be templated, so it's hidden via CSS and redrawn as
  // an overlay in _syncSelectionOverlay to match.
  private _timeTemplates(): NonNullable<Options["template"]> {
    const base: NonNullable<Options["template"]> = {
      timegridDisplayPrimaryTime: ({ time }) => formatHourMinute(time, this._timeFormat),
      timegridNowIndicatorLabel: ({ time }) => formatHourMinute(time, this._timeFormat),
    };
    if (!this._jalali) { return base; }
    // Templates are the only way TUI lets us decide what a cell says, and they run while it draws,
    // so they close over this wrapper and read the grid it is currently showing.
    return {
      ...base,
      // Month: the day number of the Jalali month the cell stands for. A cell outside that month
      // says nothing at all, which is how a Jalali month gets a clean edge on a Gregorian surface.
      monthGridHeader: (model) => {
        const cell = startOfDay(new Date(`${model.date}T00:00:00`));
        const day = this._monthGrid?.dayOf(cell) ?? 0;
        if (!day) { return ""; }
        const classes = ["toastui-calendar-weekday-grid-date"];
        // TUI marks the cell holding *its* date as today, which after relabelling is some other
        // day; ask the grid which cell today really fell in.
        if (this._monthGrid?.holdsToday(cell)) {
          classes.push("toastui-calendar-weekday-grid-date-decorator");
        }
        return `<span class="${classes.join(" ")}">${toPersianDigits(String(day))}</span>`;
      },
      // The heading of a Month "12 more" list prints a date too; it is the day of the surface month
      // the list belongs to, so map it the same way as a cell.
      monthMoreTitleDate: (moreTitle) => {
        const cell = new Date(this._calendar.getDate().toDate());
        cell.setDate(moreTitle.date);
        return toPersianDigits(String(this._monthDayOfCell(startOfDay(cell))));
      },
      // Month weekday names: one per column, in TUI's own order (`day` is 0 for Sunday). In a
      // right-to-left month the row is read from the right, so a column shows the name of the day
      // that sits at the mirrored position.
      monthDayName: (model) => {
        const column = (model.day - this._weekStartIndex + 7) % 7;
        const shown = this._rtl ? 6 - column : column;
        const weekday = (this._weekStartIndex + shown) % 7;
        return JALALI_WEEKDAYS_FA[(weekday + 1) % 7];
      },
      // Week and Day: the date TUI would print is the cell's; print the day it stands for, in
      // Jalali, keeping the weekday name so the column still reads as a day of the week.
      weekDayName: (dayName) => {
        const real = this._realDate(new Date(dayName.dateInstance.getTime()));
        const j = gregorianToJalali(real.getFullYear(), real.getMonth() + 1, real.getDate());
        const name = JALALI_WEEKDAYS_FA[jalaliWeekdayIndex(j.jy, j.jm, j.jd)];
        const today = jalaliToday();
        const isToday = today.jy === j.jy && today.jm === j.jm && today.jd === j.jd;
        // The theme leaves TUI's own today styling inert (see _calendarTheme), so the emphasis is
        // put on the header of the day it really is, in whichever column that turned out to be.
        const style = isToday ? ' style="font-weight:700"' : "";
        return `<span class="toastui-calendar-day-name__date"${style}>` +
          `${toPersianDigits(String(j.jd))}</span>` +
          `\u00a0\u00a0<span class="toastui-calendar-day-name__name"${style}>${name}</span>`;
      },
    };
  }

  // The day number printed in a month cell: the Jalali day it stands for, or the Gregorian day it
  // holds when the grid is not a Jalali month (used by the "+N more" heading).
  private _monthDayOfCell(cell: Date): number {
    const day = this._monthGrid?.dayOf(cell) ?? 0;
    return day || cell.getDate();
  }

  // True when this event occupies a single day in month view. Such events render as a dot (timed) or
  // a filled bar (all-day), neither of which has a border for _paint to accent, so it tints
  // the fill instead. Multi-day month bars (which do have a border) and day/week views are excluded.
  private _isSingleDayInMonthView(event: EventObject): boolean {
    if (this._calendar.getViewName() !== "month") { return false; }
    const start = (event.start as TZDate).toDate();
    const end = (event.end as TZDate).toDate();
    return start.getFullYear() === end.getFullYear() &&
      start.getMonth() === end.getMonth() &&
      start.getDate() === end.getDate();
  }

  // Called both when the counts change and from the container's MutationObserver, since these nodes
  // live inside markup Preact owns and any redraw takes them away.
  private _paintHiddenCounts() {
    const headers = this._container.querySelectorAll(".toastui-calendar-day-name-item");
    if (!headers.length) { return; }
    // TUI renders the day headers in the order of the visible range, so the nth header is the nth
    // day. Reading the date off the DOM would mean parsing its text, which varies by locale.
    const start = this._calendar.getDateRangeStart().toDate();
    headers.forEach((header, index) => {
      const cell = new Date(start);
      cell.setDate(cell.getDate() + index);
      // The nth header is the nth *cell*; in a mirrored week that cell stands for the day at the
      // other end of the window, and the counts are keyed by the real day.
      const day = this._realDate(cell);
      const hidden = this._hiddenPerDay.get(`${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`);
      const existing = header.querySelector(`.${cssHiddenCount.className}`);
      const text = hidden ? t("+{{count}} more", { count: hidden }) : "";
      // Rewrite only on a real change: this runs from a MutationObserver, and touching the DOM
      // unconditionally would trigger it again on every pass.
      if (!hidden) {
        existing?.remove();
      } else if (!existing) {
        header.appendChild(cssHiddenCount(text, testId("hidden-count")));
      } else if (existing.textContent !== text) {
        existing.textContent = text;
      }
    });
  }

  // Fast gate for the hot callers (mutation observer + scroll): skip the full overlay sync when
  // there's no live selection and no lingering overlay to clean up.
  private _maybeSyncSelectionOverlay() {
    const hasSelection = Boolean(this._container.querySelector(".toastui-calendar-grid-selection"));
    if (!hasSelection && this._selectionLabels.length === 0) { return; }
    this._syncSelectionOverlay();
  }

  // Draws our own guide labels on top of TUI's hidden ones while the user drags. TUI makes one
  // selection box (`.toastui-calendar-grid-selection`) per selected column, each holding a label
  // with plain text like "HH:MM - HH:MM". We keep a pool of label nodes on document.body, put each
  // over its box, and write the time in the user's local format. Safe to call as often as needed.
  private _syncSelectionOverlay() {
    // Measure the box, not the label: once the label is hidden its size becomes zero (see
    // cssCalendarContainer). The label sits in the box's top-left corner, where ours goes too.
    const boxes = this._container.querySelectorAll(".toastui-calendar-grid-selection");
    // Counts the labels really placed this time, skipping unrecognised boxes without leaving a
    // gap, so the splice below removes exactly the extra nodes.
    let used = 0;
    for (const box of boxes) {
      const label = box.querySelector(".toastui-calendar-grid-selection-label");
      const text = label && formatSelectionLabel(label.textContent || "", this._timeFormat);
      if (!text) { continue; }
      const rect = box.getBoundingClientRect();
      const overlay = this._selectionLabels[used] ||
        (this._selectionLabels[used] = document.body.appendChild(cssSelectionLabel()));
      overlay.textContent = text;
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      used++;
    }
    // Fewer overlays than last frame (selection shrank or cleared): drop the extra nodes.
    if (this._selectionLabels.length > used) {
      this._selectionLabels.splice(used).forEach(el => el.remove());
    }
  }

  private _clearSelectionOverlay() {
    this._selectionLabels.forEach(el => el.remove());
    this._selectionLabels = [];
  }
}

// The columns the user has to map, as shown in the creator panel.
//
// The five `name` keys must stay exactly as the old calendar widget had them, because documents
// saved with that widget refer to them by name.
export function getCalendarColumns(): ColumnsToMap {
  return [
    {
      name: "startDate",
      title: t("Start Date"),
      optional: false,
      type: "Date,DateTime",
      description: t("When the event starts."),
      allowMultiple: false,
      strictType: true,
    },
    {
      name: "endDate",
      title: t("End Date"),
      optional: true,
      type: "Date,DateTime",
      description: t("When the event ends. If empty, the event lasts as long as its start."),
      allowMultiple: false,
      strictType: true,
    },
    {
      name: "isAllDay",
      title: t("Is All Day"),
      optional: true,
      type: "Bool",
      description: t("Whether the event lasts all day."),
      strictType: true,
    },
    {
      name: "title",
      title: t("Title"),
      optional: false,
      type: "Text",
      description: t("The label shown on the event."),
      allowMultiple: false,
    },
    {
      name: "type",
      title: t("Type"),
      optional: true,
      type: "Choice,ChoiceList",
      description: t("Groups events by category. Each choice uses its own color and style."),
      allowMultiple: false,
    },
  ];
}

// The drag guide label is the only time label TUI builds by itself (plain 24-hour text, like
// "08:00 - 11:00"), and it gives us no template for it. So we hide it here and draw our own label in
// the local time format instead (see _syncSelectionOverlay). Editing TUI's text node does not work,
// because Preact draws the label again on every frame of the drag.
//
// TUI's own rule for this label uses three classes
// (".toastui-calendar-column .toastui-calendar-grid-selection .toastui-calendar-grid-selection-label")
// and also sets the label color inline. So we repeat the same three classes, to make our rule at
// least as strong, and hide the label with `visibility`. An inline color cannot undo `visibility`,
// and the label keeps its size, which we need in order to find where to draw our own label.
export const cssCalendarContainer = styled("div", `
  flex: 1 1 0;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  & .toastui-calendar-column .toastui-calendar-grid-selection .toastui-calendar-grid-selection-label {
    visibility: hidden;
  }
  & .toastui-calendar-day-names.toastui-calendar-month {
    padding-left: 0;
    padding-right: 0;
  }
  & .toastui-calendar-day-name-item:not(:first-child) {
    border-left: 1px solid ${theme.tableBodyBorder};
  }
  & .toastui-calendar-grid-cell-date .toastui-calendar-weekday-grid-date.toastui-calendar-weekday-grid-date-decorator {
    background-color: ${theme.controlPrimaryBg};
    color: ${theme.controlPrimaryFg};
  }
`);

// Helpers

// TUI does not export the type of its theme object (it hides it behind DeepPartial<ThemeState>),
// so we take it from Options instead. This way a typo in a nested key becomes a compile error.
type CalendarThemeOption = NonNullable<Options["theme"]>;

type TimeFormat = "12h" | "24h";
type WeekStart = "sun" | "mon" | "sat";

const HOURS_PER_DAY = 24;

// Hour labels for the axis, now-indicator, and drag-selection overlay, in 12h ("3:00 pm") or 24h
// ("15:00") style. The argument is a TUI TZDate, which exposes getHours()/getMinutes()
// like a Date (the same accessors TUI's own format tokens use), so reading local wall-clock time
// here is correct.
function formatHourMinute(
  time: { getHours(): number; getMinutes(): number },
  format: TimeFormat,
): string {
  // TUI labels the end of the last grid row as "24:00" (see formatSelectionLabel), so getHours()
  // can be 24 here; treat it as midnight rather than letting 24 % 12 fall through to noon.
  const hours = time.getHours() % HOURS_PER_DAY;
  const mm = String(time.getMinutes()).padStart(2, "0");
  if (format === "24h") {
    return `${String(hours).padStart(2, "0")}:${mm}`;
  }
  const period = hours < 12 ? "am" : "pm";
  const hour12 = hours % 12 || 12;
  return `${hour12}:${mm} ${period}`;
}

// Converts the raw text of a TUI drag-selection guide label into the same hour style used everywhere
// else on the grid. The raw text is "HH:MM - HH:MM" (a range) or a bare "HH:MM" (the non-starting
// columns of a multi-column drag). Returns null for anything that isn't one of those shapes, so the
// overlay simply skips it rather than showing garbage. Reuses formatHourMinute by wrapping each
// side's hours/minutes so it reads like a time.
function formatSelectionLabel(text: string, format: TimeFormat): string | null {
  const at = (h: string, m: string) =>
    formatHourMinute({ getHours: () => Number(h), getMinutes: () => Number(m) }, format);
  const range = /^(\d{1,2}):(\d{2}) - (\d{1,2}):(\d{2})$/.exec(text);
  if (range) { return `${at(range[1], range[2])} - ${at(range[3], range[4])}`; }
  const single = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (single) { return at(single[1], single[2]); }
  return null;
}

// ---------------------------------------------------------------------------
// Jalali dates, and a grid that reads right to left
// ---------------------------------------------------------------------------
//
// Toast UI Calendar knows about one calendar (Gregorian) and one direction (left to right). It also
// places everything by hand: every month cell, day header and event block is absolutely positioned
// from a `left` it computes, and every mouse position is turned back into a date by measuring x
// against those same offsets. So neither a stylesheet nor a transform can mirror it: the drawing
// would move but the dates under the pointer would not.
//
// What it *does* let us replace is what each date means. Both the month grid and the week grid are
// surfaces of seven columns whose dates we can relabel (`monthGridHeader`, `weekDayName`) and, for
// the month grid, whose dates we can choose (see JalaliMonthGrid). So:
//
//  - in Month the cells are made to hold a Jalali month, one Jalali day per cell;
//  - in Week and Day the dates stay real, but read right to left: date d is drawn where TUI would
//    draw its mirror inside the same seven-day window, which is exactly the cell a Persian reader
//    expects (شنبه on the right), while pointer positions still resolve to the day under the mouse
//    because we invert the same mirror on the way back.
//
// Every date crossing into TUI goes through _toTui and every date coming back through _fromTui, so
// the mirror is never applied twice or forgotten.

const MS_PER_DAY = 86400000;

/** Local midnight of the given date. */
function startOfDay(date: Date): Date {
  const d = new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/** Whole days from `a` to `b`, both read as local calendar days (DST-safe). */
function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / MS_PER_DAY);
}

/** Copies the local wall-clock time of `time` onto the calendar day of `day`. */
function withTimeOf(day: Date, time: Date): Date {
  const d = new Date(day.getTime());
  d.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds());
  return d;
}

function isRtlDocument(): boolean {
  return document.documentElement.getAttribute("dir") === "rtl";
}

/**
 * Reads any of the date shapes TUI accepts (a Date, a TZDate, or an ISO string) as a Date. TZDate
 * is a Date, so the first branch covers both of TUI's own kinds; the string form appears in events
 * that come back from TUI's state.
 */
function toDate(value: unknown): Date | null {
  if (value instanceof Date) { return value; }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * The month grid TUI draws, used as a blank 6x7 surface for a Jalali month.
 *
 * A Jalali month runs from 29 to 31 days and starts on any weekday, so it does not line up with the
 * Gregorian month TUI would render on its own. Instead we point TUI at a Gregorian month whose grid
 * is exactly six rows (42 cells, see findSixWeekMonth), and treat those cells as ours: cell `i` of
 * the month stands for day `i - lead + 1` of the Jalali month, where `lead` is the weekday of its
 * first day. Cells outside the month are left empty.
 *
 * The correspondence is the identity in a left-to-right interface and the mirror of each row in a
 * right-to-left one, which is what puts شنبه on the right while keeping the weekdays in reading
 * order. It is a one-to-one map, so a date from the grid converts back to the same day, and an
 * event lands in the cell its day occupies.
 */
class JalaliMonthGrid {
  /** Number of days in the Jalali month on the surface. */
  public readonly length: number;
  /** Weekday (0 = the first day of the week) the Jalali month starts on. */
  public readonly lead: number;

  constructor(
    public readonly jy: number,
    public readonly jm: number,
    // First cell of the surface, i.e. the start of the week holding the surface month's 1st.
    private _start: Date,
    weekStart: number,
    private _rtl: boolean,
  ) {
    this.length = jalaliMonthLength(jy, jm);
    const first = jalaliToGregorian(jy, jm, 1);
    // Saturday-based (or whatever the locale starts on) index of the 1st of the Jalali month.
    const weekday = new Date(first.gy, first.gm - 1, first.gd).getDay();
    this.lead = (weekday - weekStart + 7) % 7;
  }

  /** True when the given Jalali date belongs to this month. */
  public contains(j: JalaliDate): boolean {
    return j.jy === this.jy && j.jm === this.jm;
  }

  /** The TUI date that stands for a day of this Jalali month, keeping `time`'s wall clock. */
  public tuiDateOf(day: number, time: Date): Date | null {
    const logical = this.lead + day - 1;
    if (logical < 0 || logical > 41) { return null; }
    return withTimeOf(addDays(this._start, this._visual(logical)), time);
  }

  /** The day of this Jalali month a TUI date stands for, or 0 when the cell is outside it. */
  public dayOf(tuiDate: Date): number {
    const index = daysBetween(this._start, tuiDate);
    if (index < 0 || index > 41) { return 0; }
    const day = this._visual(index) - this.lead + 1;
    return day >= 1 && day <= this.length ? day : 0;
  }

  /** True for the TUI cell that currently holds today, when today is in the month. */
  public holdsToday(tuiDate: Date): boolean {
    const today = new Date();
    const day = this.dayOf(tuiDate);
    if (!day) { return false; }
    const j = gregorianToJalali(today.getFullYear(), today.getMonth() + 1, today.getDate());
    return this.contains(j) && j.jd === day;
  }

  // A row is seven cells and reads in the interface direction, so in a right-to-left interface the
  // nth cell of a row is the (6-n)th day.
  private _visual(logical: number): number {
    if (!this._rtl) { return logical; }
    const row = Math.floor(logical / 7) * 7;
    return row + (6 - (logical - row));
  }
}

/**
 * A Gregorian month whose month view has six week rows (42 cells), which is the size every Jalali
 * month fits in. Chosen once and reused: the surface never changes, only what its cells mean.
 */
function findSixWeekMonth(weekStart: number): Date {
  for (let year = 2026; year < 2050; year++) {
    for (let month = 0; month < 12; month++) {
      const first = new Date(year, month, 1);
      const days = new Date(year, month + 1, 0).getDate();
      const lead = (first.getDay() - weekStart + 7) % 7;
      if (Math.ceil((lead + days) / 7) === 6) { return first; }
    }
  }
  // Unreachable with any real Gregorian calendar (six-row months come around every few years).
  return new Date(2026, 7, 1);
}

// TUI's startDayOfWeek index: 0=Sun..6=Sat.
function weekStartToIndex(start: WeekStart): number {
  return start === "sat" ? 6 : (start === "mon" ? 1 : 0);
}

/**
 * The week start: Saturday where the interface language starts its week on Saturday -- every
 * Persian and Arabic reader expects the week to open on شنبه -- else Monday or Sunday, following
 * the locale (Intl: 1=Mon..7=Sun; a firstDay of 7 means Sunday).
 */
function getLocaleWeekStart(): WeekStart {
  try {
    const locale = new Intl.Locale(getUiLang() || navigator.language || "en");
    const weekInfo = (locale as any).getWeekInfo?.() ?? (locale as any).weekInfo;
    if (weekInfo?.firstDay !== undefined) {
      if (weekInfo.firstDay === 6) { return "sat"; }
      return weekInfo.firstDay === 1 ? "mon" : "sun";
    }
  } catch (e) {
    // Intl.Locale week info not supported by this browser.
  }
  return "sun";
}

/**
 * The interface language, which is not necessarily the browser's: a Persian Grist shows a Persian
 * calendar even in an English browser. Date formatting in this view follows it, so that month
 * names and digits are the ones the reader is looking at.
 */
function getUiLang(): string {
  return detectCurrentLang();
}

/**
 * The locale to format the header with: the interface language, pinned to the Gregorian calendar.
 * Persian is the case that matters -- Intl would otherwise render "Nov 2026" in Jalali terms
 * (آذر ۱۴۰۵), which would not match the month the grid is actually showing.
 */
function getTitleLocale(): string {
  const lng = getUiLang();
  if (!lng || lng === "en") { return "en"; }
  return `${lng}-u-ca-gregory`;
}

// The time format: 24h if the browser locale formats an afternoon time without an am/pm marker,
// otherwise 12h.
function getLocaleTimeFormat(): TimeFormat {
  try {
    const parts = new Intl.DateTimeFormat(navigator.language || undefined, { hour: "numeric" })
      .formatToParts(new Date(2020, 0, 1, 13, 0));
    const hasDayPeriod = parts.some(p => p.type === "dayPeriod");
    return hasDayPeriod ? "12h" : "24h";
  } catch (e) {
    // Intl.DateTimeFormat unavailable or threw; fall back to 12h.
  }
  return "12h";
}

// How many events a Day/Week column could not show, tucked into the bottom of the day header.
//
// Positioned out of the flow on purpose: TUI gives the header panel a fixed inline height and lets
// it scroll, so a label that took up room would push the day name into a scrollable overflow rather
// than appear beside it. The header itself is `position: relative`, so this anchors to it.
// See setHiddenCounts.
const cssHiddenCount = styled("div", `
  position: absolute;
  right: 4px;
  bottom: 1px;
  font-size: 10px;
  font-weight: 400;
  line-height: 12px;
  pointer-events: none;
  color: ${theme.lightText};
`);

// Our own drag guide label, drawn on top of TUI's hidden one (see cssCalendarContainer). There is
// one per selected column. It uses `position: fixed` with the box's own screen position, so we do
// not have to work out any parent offsets. It lives on document.body, outside the container that
// Preact manages, so Preact never removes it. `pointer-events: none` keeps it out of the drag.
const cssSelectionLabel = styled("div", `
  position: fixed;
  z-index: 10;
  pointer-events: none;
  padding: 0 3px;
  font-size: 11px;
  font-weight: 700;
  line-height: 14px;
  white-space: nowrap;
  color: ${theme.accentText};
`);

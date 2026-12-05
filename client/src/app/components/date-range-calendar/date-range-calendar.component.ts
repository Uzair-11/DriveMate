import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  signal
} from '@angular/core';

interface CalendarDayCell {
  iso: string;
  day: number;
  inMonth: boolean;
  disabled: boolean;
  unavailable: boolean;
  inRange: boolean;
  isStart: boolean;
  isEnd: boolean;
  isToday: boolean;
  remainingUnits: number | null;
  ariaLabel: string;
}

interface CalendarMonthView {
  title: string;
  weeks: CalendarDayCell[][];
}

const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  month: 'long',
  year: 'numeric'
});

const ARIA_DAY_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric'
});

@Component({
  selector: 'app-date-range-calendar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="drc-wrapper" role="region" aria-label="Trip date range picker">
      <div class="drc-header">
        <button
          type="button"
          class="drc-nav-btn"
          (click)="shiftMonth(-1)"
          [disabled]="!canGoPrev()"
          aria-label="Previous month">
          ‹
        </button>
        <div class="drc-legend">
          <span class="drc-legend-item"><span class="dot dot-selected"></span>Selected</span>
          <span class="drc-legend-item"><span class="dot dot-unavail"></span>Booked</span>
        </div>
        <button
          type="button"
          class="drc-nav-btn"
          (click)="shiftMonth(1)"
          [disabled]="!canGoNext()"
          aria-label="Next month">
          ›
        </button>
      </div>

      <div class="drc-months-grid">
        <div
          class="drc-month"
          *ngFor="let month of visibleMonths(); let mIdx = index"
          [class.drc-month-second]="mIdx === 1">
          <div class="drc-month-title">{{ month.title }}</div>
          <div class="drc-weekdays" aria-hidden="true">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
          </div>
          <div class="drc-weeks">
            <div class="drc-week-row" *ngFor="let week of month.weeks">
              <button
                *ngFor="let cell of week"
                type="button"
                class="drc-day-btn"
                [class.drc-outside]="!cell.inMonth"
                [class.drc-disabled]="cell.disabled"
                [class.drc-unavailable]="cell.unavailable"
                [class.drc-in-range]="cell.inRange"
                [class.drc-start]="cell.isStart"
                [class.drc-end]="cell.isEnd"
                [class.drc-today]="cell.isToday"
                [disabled]="cell.disabled || !cell.inMonth"
                [attr.aria-disabled]="cell.disabled || !cell.inMonth ? 'true' : null"
                [attr.aria-pressed]="cell.isStart || cell.isEnd"
                [attr.aria-label]="cell.ariaLabel"
                (click)="onDayClick(cell)"
                (mouseenter)="onDayHover(cell)"
                (mouseleave)="hoveredIso.set(null)">
                <span *ngIf="cell.inMonth">{{ cell.day }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="drc-footer-hint" *ngIf="selectingReturn()">
        Select your return date (or click the same day for a single-day trip).
      </div>
    </div>
  `,
  styles: [`
    .drc-wrapper {
      background: #FFFFFF;
      border: 1px solid #E2D9CE;
      border-radius: 16px;
      padding: 14px;
      box-shadow: 0 8px 24px rgba(26, 20, 16, 0.06);
    }
    .drc-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .drc-nav-btn {
      min-width: 44px;
      min-height: 44px;
      border-radius: 10px;
      border: 1px solid #DDD3C6;
      background: #FAF9F6;
      color: #1F1915;
      font-size: 20px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .drc-nav-btn:hover:not(:disabled) {
      background: #F3ECE2;
      border-color: #B45309;
    }
    .drc-nav-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .drc-nav-btn:focus-visible,
    .drc-day-btn:focus-visible {
      outline: 3px solid #D97706;
      outline-offset: 2px;
    }
    .drc-legend {
      display: flex;
      align-items: center;
      gap: 14px;
      font-size: 12px;
      color: #574D44;
      font-weight: 500;
    }
    .drc-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
    }
    .dot-selected {
      background: #1B4D3E;
    }
    .dot-unavail {
      background: #D6CFC7;
      border: 1px dashed #8C8278;
    }
    .drc-months-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 16px;
    }
    @media (min-width: 992px) {
      .drc-months-grid {
        grid-template-columns: 1fr 1fr;
      }
    }
    .drc-month-second {
      display: none;
    }
    @media (min-width: 992px) {
      .drc-month-second {
        display: block;
      }
    }
    .drc-month-title {
      text-align: center;
      font-weight: 700;
      font-size: 14px;
      color: #1F1915;
      margin-bottom: 8px;
    }
    .drc-weekdays {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      text-align: center;
      font-size: 11px;
      font-weight: 600;
      color: #6B5E53;
      margin-bottom: 4px;
    }
    .drc-weeks {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .drc-week-row {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 2px;
    }
    .drc-day-btn {
      min-width: 38px;
      min-height: 44px;
      width: 100%;
      border: 1px solid transparent;
      border-radius: 10px;
      background: #FAF9F6;
      color: #1F1915;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .drc-day-btn:hover:not(:disabled) {
      background: #EFE7DA;
      border-color: #B45309;
    }
    .drc-day-btn.drc-outside {
      background: transparent;
      cursor: default;
    }
    .drc-day-btn.drc-today {
      border-color: #B45309;
    }
    .drc-day-btn.drc-in-range {
      background: #E2EFE9;
      color: #143D31;
      border-radius: 6px;
    }
    .drc-day-btn.drc-start,
    .drc-day-btn.drc-end {
      background: #1B4D3E;
      color: #FFFFFF;
      border-radius: 10px;
      font-weight: 700;
    }
    .drc-day-btn.drc-disabled {
      background: transparent;
      color: #B5ADA3;
      cursor: not-allowed;
    }
    .drc-day-btn.drc-unavailable {
      background: #F4EFEA;
      color: #8C8278;
      text-decoration: line-through;
      cursor: not-allowed;
    }
    .drc-footer-hint {
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #FAF5EC;
      color: #5C4426;
      font-size: 12px;
      font-weight: 500;
      text-align: center;
    }
  `]
})
export class DateRangeCalendarComponent implements OnChanges {
  @Input() minDate = '';
  @Input() maxAdvanceDays = 30;
  @Input() maxDurationDays = 90;
  @Input() unavailableDates: string[] = [];
  @Input() dateAvailability: Record<string, number> = {};
  @Input() startDate = '';
  @Input() endDate = '';

  @Output() rangeSelected = new EventEmitter<{ startDate: string; endDate: string }>();
  @Output() validationMessage = new EventEmitter<string | null>();

  private draftStart = signal<string>('');
  private draftEnd = signal<string>('');
  hoveredIso = signal<string | null>(null);
  private viewYearMonth = signal<{ year: number; month: number }>(this.getCurrentIstYearMonth());
  private unavailSet = signal<Set<string>>(new Set());
  private availMap = signal<Record<string, number>>({});
  private minIsoSig = signal<string>('');

  selectingReturn = computed(() => Boolean(this.draftStart() && !this.draftEnd()));

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['unavailableDates']) {
      this.unavailSet.set(new Set(this.unavailableDates || []));
    }
    if (changes['dateAvailability']) {
      this.availMap.set(this.dateAvailability || {});
    }
    if (changes['minDate']) {
      this.minIsoSig.set(this.minDate || this.getTodayIstIso());
    }
    if (changes['startDate'] || changes['endDate']) {
      this.draftStart.set(this.startDate || '');
      this.draftEnd.set(this.endDate || '');
      if (this.startDate && /^\d{4}-\d{2}-\d{2}$/.test(this.startDate)) {
        const [y, m] = this.startDate.split('-').map(Number);
        if (y && m) {
          this.viewYearMonth.set({ year: y, month: m - 1 });
        }
      }
    }
  }

  private getTodayIstIso(): string {
    return IST_DAY_FORMATTER.format(new Date());
  }

  private getCurrentIstYearMonth(): { year: number; month: number } {
    const [y, m] = this.getTodayIstIso().split('-').map(Number);
    return { year: y, month: m - 1 };
  }

  private addDaysIso(iso: string, days: number): string {
    const dt = new Date(`${iso}T12:00:00+05:30`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return IST_DAY_FORMATTER.format(dt);
  }

  private diffDays(startIso: string, endIso: string): number {
    const s = new Date(`${startIso}T00:00:00+05:30`).getTime();
    const e = new Date(`${endIso}T00:00:00+05:30`).getTime();
    return Math.round((e - s) / 86400000);
  }

  canGoPrev(): boolean {
    const cur = this.viewYearMonth();
    const minIso = this.minIsoSig() || this.getTodayIstIso();
    const [minY, minM] = minIso.split('-').map(Number);
    return cur.year > minY || (cur.year === minY && cur.month > minM - 1);
  }

  canGoNext(): boolean {
    const cur = this.viewYearMonth();
    const base = this.getCurrentIstYearMonth();
    const monthsAhead = (cur.year - base.year) * 12 + (cur.month - base.month);
    return monthsAhead < 4;
  }

  shiftMonth(delta: number): void {
    const cur = this.viewYearMonth();
    let nextMonth = cur.month + delta;
    let nextYear = cur.year;
    while (nextMonth < 0) {
      nextMonth += 12;
      nextYear -= 1;
    }
    while (nextMonth > 11) {
      nextMonth -= 12;
      nextYear += 1;
    }
    this.viewYearMonth.set({ year: nextYear, month: nextMonth });
  }

  visibleMonths = computed<CalendarMonthView[]>(() => {
    const cur = this.viewYearMonth();
    const first = this.buildMonth(cur.year, cur.month);
    let secondMonth = cur.month + 1;
    let secondYear = cur.year;
    if (secondMonth > 11) {
      secondMonth = 0;
      secondYear += 1;
    }
    const second = this.buildMonth(secondYear, secondMonth);
    return [first, second];
  });

  private buildMonth(year: number, monthIndex: number): CalendarMonthView {
    const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1, 6, 30, 0));
    const title = MONTH_LABEL_FORMATTER.format(firstOfMonth);
    const todayIso = this.getTodayIstIso();
    const minIso = this.minIsoSig() || todayIso;
    const maxStartIso = this.addDaysIso(todayIso, this.maxAdvanceDays || 30);

    const start = this.draftStart();
    const end = this.draftEnd();
    const previewEnd = !end && start && this.hoveredIso() && this.hoveredIso()! >= start
      ? this.hoveredIso()!
      : end;
    const unavail = this.unavailSet();
    const avail = this.availMap();

    // Determine day of week (Monday=0 .. Sunday=6)
    const jsDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
    const mondayOffset = (jsDow + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

    const weeks: CalendarDayCell[][] = [];
    let currentWeek: CalendarDayCell[] = [];

    for (let i = 0; i < mondayOffset; i++) {
      currentWeek.push({
        iso: '',
        day: 0,
        inMonth: false,
        disabled: true,
        unavailable: false,
        inRange: false,
        isStart: false,
        isEnd: false,
        isToday: false,
        remainingUnits: null,
        ariaLabel: ''
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(monthIndex + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const iso = `${year}-${mm}-${dd}`;
      const isUnavailable = unavail.has(iso);

      let isBeyondWindow = false;
      if (start && !end) {
        isBeyondWindow = iso > this.addDaysIso(start, this.maxDurationDays || 90);
      } else {
        isBeyondWindow = iso > maxStartIso;
      }

      const disabled = iso < minIso || isUnavailable || isBeyondWindow;
      const isStart = Boolean(start && iso === start);
      const isEnd = Boolean(previewEnd && iso === previewEnd);
      const inRange = Boolean(start && previewEnd && iso > start && iso < previewEnd);
      const remainingUnits = avail[iso] !== undefined ? Number(avail[iso]) : null;

      const labelDate = ARIA_DAY_FORMATTER.format(new Date(`${iso}T12:00:00+05:30`));
      const statusSuffix = isUnavailable
        ? 'Unavailable — fully booked'
        : (disabled ? 'Outside booking window' : (isStart ? 'Selected pick-up date' : (isEnd ? 'Selected return date' : 'Available')));

      currentWeek.push({
        iso,
        day,
        inMonth: true,
        disabled,
        unavailable: isUnavailable,
        inRange,
        isStart,
        isEnd,
        isToday: iso === todayIso,
        remainingUnits,
        ariaLabel: `${labelDate} — ${statusSuffix}`
      });

      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
    }

    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        currentWeek.push({
          iso: '',
          day: 0,
          inMonth: false,
          disabled: true,
          unavailable: false,
          inRange: false,
          isStart: false,
          isEnd: false,
          isToday: false,
          remainingUnits: null,
          ariaLabel: ''
        });
      }
      weeks.push(currentWeek);
    }

    return { title, weeks };
  }

  onDayHover(cell: CalendarDayCell): void {
    if (!cell.inMonth || cell.disabled) return;
    if (this.draftStart() && !this.draftEnd()) {
      this.hoveredIso.set(cell.iso);
    }
  }

  onDayClick(cell: CalendarDayCell): void {
    if (!cell.inMonth || cell.disabled || !cell.iso) return;

    const currentStart = this.draftStart();
    const currentEnd = this.draftEnd();

    // Start a fresh selection if none or both were already selected, or if clicked earlier than currentStart
    if (!currentStart || (currentStart && currentEnd) || cell.iso < currentStart) {
      const todayIso = this.getTodayIstIso();
      const maxAdvanceIso = this.addDaysIso(todayIso, this.maxAdvanceDays || 30);
      if (cell.iso > maxAdvanceIso) {
        this.validationMessage.emit(`Pick-up must be within ${this.maxAdvanceDays} days from today.`);
        return;
      }
      this.validationMessage.emit(null);
      this.draftStart.set(cell.iso);
      this.draftEnd.set('');
      this.hoveredIso.set(null);
      return;
    }

    // Complete the range
    const span = this.diffDays(currentStart, cell.iso);
    if (span > (this.maxDurationDays || 90)) {
      this.validationMessage.emit(`Maximum trip duration is ${this.maxDurationDays} days.`);
      return;
    }

    // Verify no unavailable dates fall inside the selected range
    const unavail = this.unavailSet();
    for (let i = 0; i <= span; i++) {
      const dIso = this.addDaysIso(currentStart, i);
      if (unavail.has(dIso)) {
        this.validationMessage.emit(`Selected window includes unavailable date (${dIso}). Please choose continuous available dates.`);
        return;
      }
    }

    this.validationMessage.emit(null);
    this.draftEnd.set(cell.iso);
    this.hoveredIso.set(null);
    this.rangeSelected.emit({ startDate: currentStart, endDate: cell.iso });
  }
}

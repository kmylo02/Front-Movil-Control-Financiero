import { Component, ElementRef, OnInit } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { MonthComparison } from '../../core/models';
import { ReportsService } from '../../core/services/reports.service';
import { dayRef } from '../../core/utils/agenda';
import { formatMoney } from '../../core/utils/movements';
import {
  ChartBar,
  MONTH_FULL,
  ReportMonth,
  ReportYear,
  chartScale,
  compareWithPrevious,
  defaultMonth,
  hasActivity,
  isCurrentMonth,
  rateText,
  signedMoney,
} from '../../core/utils/reports';

/**
 * Reportes (§5): balance y ahorro del año, gráfico mes a mes tocable y detalle del mes elegido
 * con su comparación con el mes anterior. Los pagos de agenda pagados cuentan como gastos.
 */
@Component({
  selector: 'app-reportes',
  templateUrl: './reportes.page.html',
  styleUrls: ['./reportes.page.scss'],
  standalone: false,
})
export class ReportesPage implements OnInit {
  readonly formatMoney = formatMoney;
  readonly signedMoney = signedMoney;
  readonly rateText = rateText;

  today = dayRef();
  year = this.today.year;
  yearOptions = [this.today.year - 2, this.today.year - 1, this.today.year];

  data: ReportYear | null = null;
  loading = true;
  loadFailed = false;
  private loadSeq = 0;

  sel = this.today.month;
  lastYear: MonthComparison | null = null;
  private compareSeq = 0;

  constructor(
    private readonly api: ReportsService,
    private readonly title: Title,
    private readonly host: ElementRef<HTMLElement>,
  ) {}

  /** En pantallas angostas el gráfico se desplaza: el mes elegido queda a la vista. */
  private revealSelected(): void {
    setTimeout(() => {
      const chart = this.host.nativeElement.querySelector<HTMLElement>('.chart');
      const bar = chart?.querySelector<HTMLElement>('.bar--on');
      if (chart && bar) chart.scrollLeft = bar.offsetLeft - chart.clientWidth / 2 + bar.offsetWidth / 2;
    }, 0);
  }

  ngOnInit(): void {
    this.title.setTitle('Reportes · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.today = dayRef();
    this.load(this.data !== null);
  }

  get months(): ReportMonth[] {
    return this.data?.months ?? [];
  }
  get hasData(): boolean {
    return this.months.some(hasActivity);
  }
  get chart() {
    return chartScale(this.months);
  }
  get detail(): ReportMonth | null {
    return this.months[this.sel - 1] ?? null;
  }
  get inProgress(): boolean {
    return isCurrentMonth(this.year, this.sel, this.today);
  }
  get comparison() {
    return compareWithPrevious(this.months, this.sel, this.inProgress);
  }
  get selName(): string {
    return MONTH_FULL[this.sel - 1];
  }
  get prevName(): string {
    return this.sel > 1 ? MONTH_FULL[this.sel - 2].toLowerCase() : 'el mes anterior';
  }
  /** Comparación con el mismo mes del año anterior (la devuelve la API). */
  get yearAgo(): { total: number; change: number | null } | null {
    const c = this.lastYear;
    if (!c || c.sameMonthLastYear.totalGastado <= 0) return null;
    return { total: c.sameMonthLastYear.totalGastado, change: c.changes.expensesVsLastYear };
  }

  trackByMonth = (_: number, b: ChartBar) => b.month;
  trackByYear = (_: number, y: number) => y;

  load(silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.api.getYearly(this.year).subscribe({
      next: y => {
        if (seq !== this.loadSeq) return;
        this.data = y as unknown as ReportYear;
        const current = this.year === this.today.year ? this.today.month : null;
        // Un refresco en segundo plano no mueve el mes que la persona eligió.
        if (!silent || !hasActivity(this.months[this.sel - 1])) this.sel = defaultMonth(this.months, current);
        this.loading = false;
        this.revealSelected();
        this.loadYearAgo();
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.loading = false;
        if (!silent || !this.data) this.loadFailed = true;
      },
    });
  }

  refresh(event: Event): void {
    this.load(true);
    setTimeout(() => (event as CustomEvent).detail.complete(), 400);
  }

  pickYear(year: number): void {
    if (year === this.year) return;
    this.year = year;
    ++this.compareSeq; // descarta una comparación del año anterior en vuelo
    this.data = null;
    this.lastYear = null;
    this.load();
  }

  pickMonth(month: number): void {
    this.sel = month;
    this.loadYearAgo();
  }

  private loadYearAgo(): void {
    const seq = ++this.compareSeq;
    this.lastYear = null;
    this.api.compareMonths(this.year, this.sel).subscribe({
      next: c => {
        if (seq === this.compareSeq) this.lastYear = c;
      },
      // La comparación anual es un extra: si falla, el resto de la pantalla sigue.
      error: () => undefined,
    });
  }
}

import { Component, ElementRef, OnInit } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ReportsService } from '../../core/services/reports.service';
import { dayRef } from '../../core/utils/agenda';
import { formatMoney } from '../../core/utils/movements';
import {
  ChartBar,
  MONTH_FULL,
  ReportMonth,
  chartScale,
  compareWithPrevious,
  defaultMonth,
  hasActivity,
  isCurrentMonth,
  yearTotals,
} from '../../core/utils/reports';

/**
 * Reportes (§5, Fase 11): cuánto se pagó de la agenda en el año, gráfico mes a mes tocable y
 * detalle del mes elegido con su comparación con el mes anterior. Los ingresos y los gastos del
 * día a día están ocultos, así que no aparecen.
 */
@Component({
  selector: 'app-reportes',
  templateUrl: './reportes.page.html',
  styleUrls: ['./reportes.page.scss'],
  standalone: false,
})
export class ReportesPage implements OnInit {
  readonly formatMoney = formatMoney;

  today = dayRef();
  year = this.today.year;
  yearOptions = [this.today.year - 2, this.today.year - 1, this.today.year];

  months: ReportMonth[] = [];
  loaded = false;
  loading = true;
  loadFailed = false;
  private loadSeq = 0;

  sel = this.today.month;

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
    this.load(this.loaded);
  }

  get hasData(): boolean {
    return this.months.some(hasActivity);
  }
  get totals() {
    return yearTotals(this.months);
  }
  get topMonthName(): string {
    const top = this.totals.topMonth;
    return top === null ? '—' : MONTH_FULL[top - 1];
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

  trackByMonth = (_: number, b: ChartBar) => b.month;
  trackByYear = (_: number, y: number) => y;

  load(silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.api.getYearly(this.year).subscribe({
      next: y => {
        if (seq !== this.loadSeq) return;
        // Siempre 12 entradas, por número de mes: si la API omite uno, no se corre el resto.
        this.months = Array.from({ length: 12 }, (_, i) => ({
          month: i + 1,
          agendaPaid: y.months.find(m => m.month === i + 1)?.agendaPaid ?? 0,
        }));
        this.loaded = true;
        const current = this.year === this.today.year ? this.today.month : null;
        // Un refresco en segundo plano no mueve el mes que la persona eligió.
        if (!silent || !hasActivity(this.months[this.sel - 1])) this.sel = defaultMonth(this.months, current);
        this.loading = false;
        this.revealSelected();
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.loading = false;
        if (!silent || !this.loaded) this.loadFailed = true;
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
    this.months = [];
    this.loaded = false;
    this.load();
  }

  pickMonth(month: number): void {
    this.sel = month;
  }
}

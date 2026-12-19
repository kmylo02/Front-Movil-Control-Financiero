import { Component, OnInit } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MONTH_NAMES, PeriodSalary } from '../../core/models';
import { BillItemsService } from '../../core/services/bill-items.service';
import { PayConfigService } from '../../core/services/pay-config.service';
import { PeriodSalariesService } from '../../core/services/period-salaries.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  AgendaBill,
  AgendaTab,
  agendaTotals,
  billCategory,
  billDay,
  billState,
  dayRef,
  groupAgenda,
  monthWord,
  nextPayment,
  stateLabel,
  tabCounts,
} from '../../core/utils/agenda';
import { formatMoney, shiftMonth } from '../../core/utils/movements';
import { balanceText, effectiveSalaries, periodTitle } from '../../core/utils/pay-periods-ui';
import { PeriodSummary, currentPeriod, groupByPeriod } from '../../core/utils/periods';

/**
 * Resumen (§4, Fase 11, móvil): lo que falta por pagar este mes, cada sueldo con lo que sobra o
 * falta, avance de pagos y la agenda con pestañas y "Pagar" en cada fila. Los gastos e ingresos
 * del día a día están ocultos.
 */
@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  standalone: false,
})
export class DashboardPage implements OnInit {
  readonly formatMoney = formatMoney;
  today = dayRef();

  year = this.today.year;
  month = this.today.month;

  loading = true;
  failed = false;
  private loadSeq = 0;
  private loaded = false;

  bills: AgendaBill[] = [];
  private salaries: PeriodSalary[] = [];
  tab: AgendaTab = 'pending';
  busyId: string | null = null;
  errorMsg = '';

  constructor(
    private readonly billsApi: BillItemsService,
    private readonly salariesApi: PeriodSalariesService,
    private readonly pay: PayConfigService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Resumen · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.today = dayRef(); // Ionic mantiene la página viva: "hoy" se refresca al volver
    this.load(undefined, this.loaded);
  }

  get monthLabel(): string {
    return `${MONTH_NAMES[this.month - 1]} ${this.year}`;
  }
  get isCurrentMonth(): boolean {
    return this.year === this.today.year && this.month === this.today.month;
  }
  get totals() {
    return agendaTotals(this.bills, this.today);
  }
  get next(): AgendaBill | null {
    return nextPayment(this.bills, this.today);
  }
  get counts() {
    return tabCounts(this.bills);
  }
  get tabs(): { value: AgendaTab; label: string; count: number }[] {
    const c = this.counts;
    return [
      { value: 'pending', label: 'Por pagar', count: c.pending },
      { value: 'paid', label: 'Pagados', count: c.paid },
      { value: 'all', label: 'Todos', count: c.all },
    ];
  }
  get rows(): AgendaBill[] {
    return groupAgenda(this.bills, this.today, this.tab)
      .reduce<AgendaBill[]>((all, g) => all.concat(g.bills), [])
      .slice(0, 8);
  }
  /** Un resumen por sueldo: pagos, sueldo y cuánto sobra o falta. */
  get periods(): PeriodSummary<AgendaBill>[] {
    const config = this.pay.config();
    return groupByPeriod(this.bills, effectiveSalaries(this.salaries, this.pay.defaultSalaries(), config), this.year, this.month, config);
  }
  /** Periodo en el que estamos hoy (solo con dos sueldos y en el mes actual). */
  get activePeriod(): number | null {
    return this.isCurrentMonth && this.periods.length === 2 ? currentPeriod(this.today, this.pay.config()) : null;
  }
  get emptyText(): string {
    if (this.bills.length === 0) return `Aún no hay pagos en ${this.monthLabel}.`;
    return this.tab === 'paid' ? 'Aún no has marcado pagos este mes.' : 'Todo al día. No tienes pagos pendientes.';
  }

  trackByValue = (_: number, t: { value: string }): string => t.value;
  trackById = (_: number, b: { _id: string }): string => b._id;
  trackByPeriod = (_: number, p: { index: number }): number => p.index;

  periodName(p: PeriodSummary<AgendaBill>): string {
    return periodTitle(p.index, p.payDay, this.pay.config());
  }
  balanceValue(p: PeriodSummary<AgendaBill>): string {
    if (p.balance === null) return 'Sin sueldo';
    return `${p.status === 'shortfall' ? '− ' : ''}${formatMoney(p.balance)}`;
  }
  balanceHint(p: PeriodSummary<AgendaBill>): string {
    return `${balanceText(p.status, p.balance)} · Pagos ${formatMoney(p.total)}`;
  }

  state(bill: AgendaBill) {
    return billState(bill, this.today);
  }
  label(bill: AgendaBill): string {
    return stateLabel(bill, this.today);
  }
  catName(bill: AgendaBill): string {
    return billCategory(bill)?.name ?? 'Sin categoría';
  }
  day(bill: AgendaBill): number {
    return billDay(bill);
  }
  mon(bill: AgendaBill): string {
    return monthWord(bill.month).slice(0, 3);
  }

  load(done?: () => void, silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.failed = false;
    forkJoin({
      bills: this.billsApi.getByMonth(this.year, this.month).pipe(catchError(() => of(null))),
      salaries: this.salariesApi.getByMonth(this.year, this.month).pipe(catchError(() => of(null))),
      pay: this.pay.load().pipe(catchError(() => of(null))),
    }).subscribe(r => {
      done?.();
      if (seq !== this.loadSeq) return;
      this.loading = false;
      // Sin agenda, sueldos o configuración de cobro se mostraría un "sobra/falta" falso.
      if (!r.bills || !r.salaries || !r.pay) {
        if (!this.loaded) this.failed = true;
        else this.errorMsg = 'No pudimos actualizar el resumen. Revisa tu conexión.';
        return;
      }
      this.errorMsg = '';
      this.bills = r.bills as unknown as AgendaBill[];
      this.salaries = r.salaries;
      this.loaded = true;
    });
  }

  refresh(event: Event): void {
    this.load(() => (event.target as HTMLIonRefresherElement).complete(), true);
  }

  changeMonth(delta: number): void {
    const next = shiftMonth(this.year, this.month, delta);
    this.year = next.year;
    this.month = next.month;
    this.loaded = false;
    this.bills = [];
    this.salaries = [];
    this.load();
  }

  togglePaid(bill: AgendaBill): void {
    if (this.busyId) return;
    this.busyId = bill._id;
    this.billsApi.setPaid(bill._id, bill.status !== 'paid').subscribe({
      next: updated => {
        this.busyId = null;
        // La fila cambia al instante: un segundo toque no deshace el pago mientras se recarga.
        this.bills = this.bills.map(b => (b._id === bill._id ? { ...b, status: updated.status } : b));
        this.load(undefined, true); // los totales dependen del estado: se recalcula todo
      },
      error: (err: unknown) => {
        this.busyId = null;
        this.errorMsg = apiErrorMessage(err, 'No se pudo actualizar el pago.');
      },
    });
  }

  dismissError(): void {
    this.errorMsg = '';
  }
}

import { Component, OnInit } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MONTH_NAMES, MonthlySummary } from '../../core/models';
import { BillItemsService } from '../../core/services/bill-items.service';
import { IncomesService } from '../../core/services/incomes.service';
import { ReportsService } from '../../core/services/reports.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  AgendaBill,
  AgendaTab,
  agendaTotals,
  availability,
  billCategory,
  billState,
  dayRef,
  groupAgenda,
  monthWord,
  stateLabel,
  tabCounts,
} from '../../core/utils/agenda';
import { formatMoney, shiftMonth } from '../../core/utils/movements';

/**
 * Resumen (§4, móvil): "Disponible hoy" (saldo anterior + ingresos − gastos pagados), cuánto
 * quedaría si se paga lo pendiente, avance de pagos y la agenda con pestañas y "Pagar" en cada fila.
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

  private summary: MonthlySummary | null = null;
  private prevSummary: MonthlySummary | null = null;
  bills: AgendaBill[] = [];
  tab: AgendaTab = 'pending';
  busyId: string | null = null;
  errorMsg = '';

  constructor(
    private readonly reports: ReportsService,
    private readonly incomesApi: IncomesService,
    private readonly billsApi: BillItemsService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Resumen · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.today = dayRef(); // Ionic mantiene la página viva: "hoy" se refresca al volver
    this.load(undefined, this.summary !== null);
  }

  get monthLabel(): string {
    return `${MONTH_NAMES[this.month - 1]} ${this.year}`;
  }
  get prevMonthName(): string {
    return MONTH_NAMES[shiftMonth(this.year, this.month, -1).month - 1];
  }
  get isCurrentMonth(): boolean {
    return this.year === this.today.year && this.month === this.today.month;
  }
  get totals() {
    return agendaTotals(this.bills, this.today);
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
  get incomesTotal(): number {
    return this.summary?.totalIncomes ?? 0;
  }
  get paidTotal(): number {
    return (this.summary?.totalExpenses ?? 0) + this.totals.paid;
  }
  get previousBalance(): number {
    return this.prevSummary?.balance ?? 0;
  }
  get avail() {
    return availability(this.previousBalance, this.incomesTotal, this.paidTotal, this.totals.pending);
  }
  get emptyText(): string {
    if (this.bills.length === 0) return `Aún no hay pagos en ${this.monthLabel}.`;
    return this.tab === 'paid' ? 'Aún no has marcado pagos este mes.' : 'Todo al día. No tienes pagos pendientes.';
  }

  trackByValue = (_: number, t: { value: string }): string => t.value;
  trackById = (_: number, b: { _id: string }): string => b._id;

  state(bill: AgendaBill) {
    return billState(bill, this.today);
  }
  label(bill: AgendaBill): string {
    return stateLabel(bill, this.today);
  }
  catName(bill: AgendaBill): string {
    return billCategory(bill)?.name ?? 'Sin categoría';
  }
  mon(bill: AgendaBill): string {
    return monthWord(bill.month).slice(0, 3);
  }
  money(n: number): string {
    return `${n < 0 ? '− ' : ''}${formatMoney(n)}`;
  }

  load(done?: () => void, silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.failed = false;
    const prev = shiftMonth(this.year, this.month, -1);
    forkJoin({
      summary: this.reports.getMonthly(this.year, this.month).pipe(catchError(() => of(null))),
      prevSummary: this.reports.getMonthly(prev.year, prev.month).pipe(catchError(() => of(null))),
      bills: this.billsApi.getByMonth(this.year, this.month).pipe(catchError(() => of(null))),
    }).subscribe(r => {
      done?.();
      if (seq !== this.loadSeq) return;
      this.loading = false;
      // Sin resumen o sin agenda no hay números confiables que mostrar.
      if (!r.summary || !r.prevSummary || !r.bills) {
        if (this.summary === null) this.failed = true;
        else this.errorMsg = 'No pudimos actualizar el resumen. Revisa tu conexión.';
        return;
      }
      this.errorMsg = '';
      this.summary = r.summary;
      this.prevSummary = r.prevSummary;
      this.bills = r.bills as unknown as AgendaBill[];
    });
  }

  refresh(event: Event): void {
    this.load(() => (event.target as HTMLIonRefresherElement).complete(), true);
  }

  changeMonth(delta: number): void {
    const next = shiftMonth(this.year, this.month, delta);
    this.year = next.year;
    this.month = next.month;
    this.summary = null;
    this.load();
  }

  togglePaid(bill: AgendaBill): void {
    if (this.busyId) return;
    this.busyId = bill._id;
    this.billsApi.setPaid(bill._id, bill.status !== 'paid').subscribe({
      next: () => {
        this.busyId = null;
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

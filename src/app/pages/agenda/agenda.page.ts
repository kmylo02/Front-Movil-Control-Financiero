import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { BillItem, Category, MONTH_NAMES, PeriodSalary } from '../../core/models';
import { BillItemsService } from '../../core/services/bill-items.service';
import { CategoriesService } from '../../core/services/categories.service';
import { PayConfigService } from '../../core/services/pay-config.service';
import { PeriodSalariesService } from '../../core/services/period-salaries.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  AgendaBill,
  AgendaTab,
  BillFormErrors,
  MAX_BILL_NAME,
  agendaTotals,
  billCategory,
  billState,
  dayRef,
  defaultBillDate,
  billDay,
  hasBillErrors,
  matchesTab,
  monthBounds,
  monthWord,
  stateLabel,
  tabCounts,
  validateBill,
} from '../../core/utils/agenda';
import { formatAmountInput, formatMoney, parseAmount, shiftMonth } from '../../core/utils/movements';
import {
  PayFormErrors,
  PayFormValue,
  balanceText,
  effectiveSalaries,
  hasPayErrors,
  payConfigLabel,
  periodChoiceLabel,
  periodRange,
  periodTitle,
  toDefaultSalaries,
  toPayConfig,
  toPayForm,
  validatePayForm,
  validateSalary,
} from '../../core/utils/pay-periods-ui';
import { PayFrequency, PeriodIndex, PeriodSummary, autoPeriodOf, defaultPayConfig, groupByPeriod, isValidOverride, periodCount } from '../../core/utils/periods';

type Sheet = 'actions' | 'confirm' | 'form' | 'salary' | 'pay' | null;

/**
 * Agenda de pagos (§4, móvil): totales y avance, pestañas Por pagar / Pagados / Todos, lista
 * Vencidos / Próximos / Pagados con "Marcar pagado" en cada fila. Tocar la fila abre una hoja
 * con Editar / Eliminar; el formulario y la confirmación también son hojas inferiores.
 */
@Component({
  selector: 'app-agenda',
  templateUrl: './agenda.page.html',
  styleUrls: ['./agenda.page.scss'],
  standalone: false,
})
export class AgendaPage implements OnInit, OnDestroy {
  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  readonly formatMoney = formatMoney;
  readonly maxName = MAX_BILL_NAME;
  today = dayRef();

  year = this.today.year;
  month = this.today.month;

  bills: AgendaBill[] = [];
  private salaries: PeriodSalary[] = [];
  categories: Category[] = [];
  loading = true;
  loadFailed = false;
  private loadSeq = 0;
  private loaded = false;

  tab: AgendaTab = 'pending';
  busyId: string | null = null;
  bringing = false;

  sheet: Sheet = null;
  selected: AgendaBill | null = null;
  editing: AgendaBill | null = null;
  busy = false;
  ok = '';
  errorMsg = '';

  fName = '';
  fAmount = '';
  fDate = '';
  fCategory = '';
  fRepeat = false;
  fPaid = false;
  fPeriod: 'auto' | '1' | '2' = 'auto';
  tried = false;
  serverError = '';

  constructor(
    private readonly api: BillItemsService,
    private readonly categoriesApi: CategoriesService,
    private readonly salariesApi: PeriodSalariesService,
    private readonly pay: PayConfigService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly title: Title,
  ) {}

  private querySub?: Subscription;

  ngOnInit(): void {
    this.title.setTitle('Agenda de pagos · Control Financiero');
    // El "+" de la barra llega con `?nuevo=1`, también cuando ya estás en esta pantalla.
    this.querySub = this.route.queryParamMap.subscribe(params => {
      if (!params.has('nuevo')) return;
      this.openNew();
      void this.router.navigate([], { queryParams: { nuevo: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }

  ngOnDestroy(): void {
    this.querySub?.unsubscribe();
  }

  ionViewWillEnter(): void {
    this.today = dayRef(); // Ionic mantiene la página viva: "hoy" se refresca al volver
    this.errorMsg = '';
    this.categoriesApi.getActive('expense').subscribe({
      next: list => (this.categories = list),
      error: () => (this.errorMsg = 'No pudimos cargar las categorías. Recarga para elegir una.'),
    });
    this.load(undefined, this.loaded);
  }

  get monthLabel(): string {
    return `${MONTH_NAMES[this.month - 1]} ${this.year}`;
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
  get config() {
    return this.pay.config();
  }
  get payLoaded(): boolean {
    return this.pay.loaded();
  }
  get configLabel(): string {
    return payConfigLabel(this.config);
  }
  get biweekly(): boolean {
    return periodCount(this.config) === 2;
  }
  /** Sueldo de cada periodo: el del mes si se registró, si no el que se precarga por defecto. */
  private get salaryRows() {
    return effectiveSalaries(this.salaries, this.pay.defaultSalaries(), this.config);
  }
  get periods(): PeriodSummary<AgendaBill>[] {
    return groupByPeriod(this.bills, this.salaryRows, this.year, this.month, this.config);
  }
  /** Los pagos de cada sueldo que pasan la pestaña elegida. Los periodos vacíos se omiten. */
  get sections() {
    return this.periods
      .map(p => {
        const rows = p.bills.filter(b => matchesTab(b, this.tab));
        return { period: p, rows, total: rows.reduce((sum, b) => sum + b.amount, 0) };
      })
      .filter(section => section.rows.length > 0);
  }
  /** Opciones de "Se paga con": automático (con a qué sueldo cae esa fecha) y cada sueldo. */
  get periodChoices(): { value: string; label: string }[] {
    const day = Number(this.fDate.slice(8, 10)) || 1;
    const auto = autoPeriodOf(day, this.year, this.month, this.config);
    return [
      { value: 'auto', label: `Automático · según la fecha (Sueldo ${auto})` },
      { value: '1', label: periodChoiceLabel(1, this.config) },
      { value: '2', label: periodChoiceLabel(2, this.config) },
    ];
  }
  get bounds() {
    return monthBounds(this.year, this.month);
  }
  get errors(): BillFormErrors {
    return validateBill(
      { name: this.fName, amount: this.fAmount, date: this.fDate, categoryId: this.fCategory, repeat: this.fRepeat, paid: this.fPaid },
      this.year,
      this.month,
    );
  }
  /** Activas, más la categoría actual del pago si ya está inactiva. */
  get formCategories(): { id: string; name: string }[] {
    const list = this.categories.map(c => ({ id: c._id, name: c.name }));
    const current = this.editing ? billCategory(this.editing) : null;
    if (current && !list.some(c => c.id === current._id)) list.push({ id: current._id, name: `${current.name} (inactiva)` });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  get emptyText(): string {
    if (this.tab === 'paid') return 'Aún no has marcado pagos este mes.';
    if (this.tab === 'pending' && this.bills.length > 0) return 'Todo al día. No tienes pagos pendientes.';
    return `Aún no hay pagos en ${this.monthLabel}.`;
  }

  trackBySection = (_: number, s: { period: { index: number } }): number => s.period.index;
  trackByPeriod = (_: number, p: { index: number }): number => p.index;
  trackById = (_: number, b: { _id: string }): string => b._id;
  trackByValue = (_: number, t: { value: string }): string => t.value;
  trackByCat = (_: number, c: { id: string }): string => c.id;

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
  day(bill: AgendaBill): number {
    return billDay(bill);
  }
  periodName(p: PeriodSummary<AgendaBill>): string {
    return periodTitle(p.index, p.payDay, this.config);
  }
  periodRangeText(p: PeriodSummary<AgendaBill>): string {
    return periodRange(p.index, this.year, this.month, this.config);
  }
  balance(p: PeriodSummary<AgendaBill>): string {
    return balanceText(p.status, p.balance);
  }
  /** El pago está fijado a mano a un sueldo (solo se nota en quincenal). */
  pinned(bill: AgendaBill): boolean {
    return this.biweekly && isValidOverride(bill.periodOverride, this.config);
  }
  salaryIsDefault(index: PeriodIndex): boolean {
    return this.salaryRows.some(r => r.periodIndex === index && r.isDefault);
  }

  load(done?: () => void, silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    // La configuración de cobro va con la carga: sin ella se agruparía con la mensual por defecto.
    forkJoin({
      rows: this.api.getByMonth(this.year, this.month),
      salaries: this.salariesApi.getByMonth(this.year, this.month),
      pay: this.pay.load(),
    }).subscribe({
      next: ({ rows, salaries }) => {
        if (seq === this.loadSeq) {
          this.bills = rows as unknown as AgendaBill[];
          this.salaries = salaries;
          this.loaded = true;
          this.loading = false;
        }
        done?.();
      },
      error: () => {
        if (seq === this.loadSeq) {
          this.loading = false;
          if (silent) this.errorMsg = 'No pudimos actualizar la agenda. Revisa tu conexión.';
          else this.loadFailed = true;
        }
        done?.();
      },
    });
  }

  refresh(event: Event): void {
    this.load(() => (event.target as HTMLIonRefresherElement).complete(), true);
  }

  changeMonth(delta: number): void {
    const next = shiftMonth(this.year, this.month, delta);
    this.year = next.year;
    this.month = next.month;
    // El mes nuevo no se muestra con los pagos y sueldos del anterior mientras carga o si falla.
    this.bills = [];
    this.salaries = [];
    this.loaded = false;
    this.load();
  }

  // ── Marcar pagado / deshacer ────────────────────────────────────────
  togglePaid(bill: AgendaBill): void {
    if (this.busyId) return;
    this.busyId = bill._id;
    this.api.setPaid(bill._id, bill.status !== 'paid').subscribe({
      next: updated => {
        this.busyId = null;
        this.bills = this.bills.map(b => (b._id === bill._id ? { ...b, status: updated.status } : b));
        this.load(undefined, true);
      },
      error: (err: unknown) => {
        this.busyId = null;
        this.errorMsg = apiErrorMessage(err, 'No se pudo actualizar el pago.');
        this.ok = '';
      },
    });
  }

  // ── Hojas ───────────────────────────────────────────────────────────
  openActions(bill: AgendaBill): void {
    this.selected = bill;
    this.sheet = 'actions';
  }

  closeSheet(): void {
    if (!this.busy) this.sheet = null;
  }

  openNew(): void {
    if (this.busy) return;
    this.editing = null;
    this.fName = '';
    this.fAmount = '';
    this.fDate = defaultBillDate(this.year, this.month, this.today);
    this.fCategory = '';
    this.fRepeat = false;
    this.fPaid = false;
    this.fPeriod = 'auto';
    this.openForm();
  }

  editSelected(): void {
    const bill = this.selected;
    if (!bill) return;
    this.editing = bill;
    this.fName = bill.name;
    this.fAmount = formatAmountInput(String(Math.round(bill.amount)));
    this.fDate = `${bill.year}-${String(bill.month).padStart(2, '0')}-${String(billDay(bill)).padStart(2, '0')}`;
    this.fCategory = billCategory(bill)?._id ?? '';
    this.fRepeat = bill.isRecurring;
    this.fPaid = bill.status === 'paid';
    this.fPeriod = isValidOverride(bill.periodOverride, this.config) ? (String(bill.periodOverride) as '1' | '2') : 'auto';
    this.openForm();
  }

  private openForm(): void {
    this.tried = false;
    this.serverError = '';
    this.sheet = 'form';
    // Si la hoja ya estaba abierta (venimos de las acciones), el foco se perdió con el botón.
    setTimeout(() => this.focusName(), 350);
  }

  focusName(): void {
    this.nameInput?.nativeElement.focus();
  }

  onAmount(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.fAmount = formatAmountInput(input.value);
    input.value = this.fAmount;
    this.serverError = '';
  }

  save(event: Event): void {
    event.preventDefault();
    if (this.busy) return;
    this.tried = true;
    if (hasBillErrors(this.errors)) return;
    const body = {
      name: this.fName.trim(),
      amount: parseAmount(this.fAmount),
      dueDay: Number(this.fDate.slice(8, 10)),
      year: this.year,
      month: this.month,
      isRecurring: this.fRepeat,
      paid: this.fPaid,
      notes: this.editing?.notes ?? '',
      // null = "Sin categoría" (al editar, quita la anterior).
      categoryId: this.fCategory || null,
      // Quincenal: el sueldo elegido, o null para volver al automático. Mensual: no se envía (conserva lo guardado).
      ...(this.biweekly ? { periodOverride: this.fPeriod === 'auto' ? null : (Number(this.fPeriod) as 1 | 2) } : {}),
    };
    const editing = this.editing;
    this.busy = true;
    this.serverError = '';
    const request = editing
      ? this.api.update(editing._id, body as unknown as Partial<BillItem>)
      : this.api.create(body as unknown as Partial<BillItem>);
    request.subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        this.notice(`${editing ? 'Pago actualizado' : 'Pago agregado a la agenda'}: ${body.name} por ${formatMoney(body.amount)}.`);
        this.load(undefined, true);
      },
      error: (err: unknown) => {
        this.busy = false;
        this.serverError = apiErrorMessage(err, 'No pudimos guardar. Intenta de nuevo.');
      },
    });
  }

  askDelete(): void {
    this.sheet = 'confirm';
  }

  confirmDelete(): void {
    const bill = this.selected;
    if (!bill || this.busy) return;
    this.busy = true;
    this.api.delete(bill._id).subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        this.notice(`Pago eliminado de la agenda: ${bill.name}.`);
        this.load(undefined, true);
      },
      error: (err: unknown) => {
        this.busy = false;
        this.sheet = null;
        this.errorMsg = apiErrorMessage(err, 'No se pudo eliminar. Intenta de nuevo.');
        this.ok = '';
      },
    });
  }

  // ── Traer recurrentes ───────────────────────────────────────────────
  bringRecurring(): void {
    if (this.bringing) return;
    this.bringing = true;
    this.api.bringRecurring(this.year, this.month).subscribe({
      next: ({ copied }) => {
        this.bringing = false;
        this.notice(
          copied > 0
            ? `Se agregaron ${copied} ${copied === 1 ? 'pago' : 'pagos'} del mes anterior.`
            : 'Los pagos recurrentes del mes anterior ya están en esta agenda.',
        );
        if (copied > 0) this.load(undefined, true);
      },
      error: (err: unknown) => {
        this.bringing = false;
        this.errorMsg = apiErrorMessage(err, 'No se pudieron traer los recurrentes.');
        this.ok = '';
      },
    });
  }

  // ── Sueldo del periodo ─────────────────────────────────────────────
  salaryFor: PeriodIndex | null = null;
  salaryText = '';
  salaryTried = false;
  salaryError = '';

  get salaryFieldError(): string | undefined {
    return this.salaryTried ? validateSalary(this.salaryText) : undefined;
  }
  get salaryTitle(): string {
    const p = this.salaryFor ? this.periods.find(x => x.index === this.salaryFor) : null;
    return p ? this.periodName(p) : '';
  }
  /** Hay un sueldo registrado para este mes (no solo el precargado): se puede quitar. */
  get salaryRemovable(): boolean {
    return this.salaries.some(s => s.periodIndex === this.salaryFor);
  }

  openSalary(p: PeriodSummary<AgendaBill>): void {
    this.salaryFor = p.index;
    this.salaryText = p.salary !== null ? formatAmountInput(String(Math.round(p.salary))) : '';
    this.salaryTried = false;
    this.salaryError = '';
    this.sheet = 'salary';
  }

  onSalary(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.salaryText = formatAmountInput(input.value);
    input.value = this.salaryText;
    this.salaryError = '';
  }

  saveSalary(event: Event): void {
    event.preventDefault();
    const index = this.salaryFor;
    if (!index || this.busy) return;
    this.salaryTried = true;
    if (validateSalary(this.salaryText)) return;
    this.busy = true;
    this.salaryError = '';
    this.salariesApi.set(this.year, this.month, index, parseAmount(this.salaryText)).subscribe({
      next: saved => {
        this.busy = false;
        this.sheet = null;
        this.salaries = [...this.salaries.filter(s => s.periodIndex !== saved.periodIndex), saved];
      },
      error: (err: unknown) => {
        this.busy = false;
        this.salaryError = apiErrorMessage(err, 'No pudimos guardar el sueldo. Intenta de nuevo.');
      },
    });
  }

  removeSalary(): void {
    const index = this.salaryFor;
    if (!index || this.busy) return;
    this.busy = true;
    this.salaryError = '';
    this.salariesApi.remove(this.year, this.month, index).subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        this.salaries = this.salaries.filter(s => s.periodIndex !== index);
      },
      error: (err: unknown) => {
        this.busy = false;
        this.salaryError = apiErrorMessage(err, 'No pudimos quitar el sueldo. Intenta de nuevo.');
      },
    });
  }

  // ── Cobro (mensual / quincenal) ────────────────────────────────────
  payForm: PayFormValue = toPayForm(defaultPayConfig(), []);
  private payInitial: PayFormValue = this.payForm;
  payTried = false;
  payError = '';

  get payErrors(): PayFormErrors {
    return validatePayForm(this.payForm);
  }
  get payBiweekly(): boolean {
    return this.payForm.frequency === 'biweekly';
  }
  /** Aviso de reasignación solo si cambió la frecuencia o los días de cobro. */
  get payChanged(): boolean {
    const f = this.payForm;
    const i = this.payInitial;
    return f.frequency !== i.frequency || f.day1 !== i.day1 || (f.frequency === 'biweekly' && f.day2 !== i.day2);
  }

  openPay(): void {
    if (!this.payLoaded) return;
    this.payForm = toPayForm(this.pay.config(), this.pay.defaultSalaries());
    this.payInitial = this.payForm;
    this.payTried = false;
    this.payError = '';
    this.sheet = 'pay';
  }

  setFrequency(frequency: PayFrequency): void {
    const f = this.payForm;
    // Al pasar a quincenal se sugieren 15 y 30 si no había un segundo día.
    this.payForm =
      frequency === 'biweekly' && f.day2 === ''
        ? { ...f, frequency, day1: f.day1 === '1' ? '15' : f.day1, day2: '30' }
        : { ...f, frequency };
    this.payError = '';
  }

  onPayDay(field: 'day1' | 'day2', event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.value.replace(/\D/g, '').slice(0, 2);
    input.value = value;
    this.payForm = { ...this.payForm, [field]: value };
    this.payError = '';
  }

  onPayAmount(field: 'salary1' | 'salary2', event: Event): void {
    const input = event.target as HTMLInputElement;
    input.value = formatAmountInput(input.value);
    this.payForm = { ...this.payForm, [field]: input.value };
    this.payError = '';
  }

  savePay(event: Event): void {
    event.preventDefault();
    if (this.busy) return;
    this.payTried = true;
    if (hasPayErrors(this.payErrors)) return;
    const f = this.payForm;
    this.busy = true;
    this.payError = '';
    this.pay.save(toPayConfig(f), toDefaultSalaries(f)).subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        this.notice(`Cobro actualizado: ${this.configLabel}.`);
      },
      error: (err: unknown) => {
        this.busy = false;
        this.payError = apiErrorMessage(err, 'No pudimos guardar. Intenta de nuevo.');
      },
    });
  }

  onPeriod(event: Event): void {
    this.fPeriod = (event.target as HTMLSelectElement).value as 'auto' | '1' | '2';
    this.serverError = '';
  }

  private notice(text: string): void {
    this.ok = text;
    this.errorMsg = '';
  }

  dismissNotice(): void {
    this.ok = '';
    this.errorMsg = '';
  }
}

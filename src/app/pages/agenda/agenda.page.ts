import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { BillItem, Category, MONTH_NAMES } from '../../core/models';
import { BillItemsService } from '../../core/services/bill-items.service';
import { CategoriesService } from '../../core/services/categories.service';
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
  groupAgenda,
  hasBillErrors,
  monthBounds,
  monthWord,
  stateLabel,
  tabCounts,
  validateBill,
} from '../../core/utils/agenda';
import { formatAmountInput, formatMoney, parseAmount, shiftMonth } from '../../core/utils/movements';

type Sheet = 'actions' | 'confirm' | 'form' | null;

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
export class AgendaPage implements OnInit {
  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  readonly formatMoney = formatMoney;
  readonly maxName = MAX_BILL_NAME;
  today = dayRef();

  year = this.today.year;
  month = this.today.month;

  bills: AgendaBill[] = [];
  categories: Category[] = [];
  loading = true;
  loadFailed = false;
  private loadSeq = 0;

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
  tried = false;
  serverError = '';

  constructor(
    private readonly api: BillItemsService,
    private readonly categoriesApi: CategoriesService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Agenda de pagos · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.today = dayRef(); // Ionic mantiene la página viva: "hoy" se refresca al volver
    this.categoriesApi.getActive('expense').subscribe({
      next: list => (this.categories = list),
      error: () => (this.errorMsg = 'No pudimos cargar las categorías. Recarga para elegir una.'),
    });
    this.load();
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
  get groups() {
    return groupAgenda(this.bills, this.today, this.tab);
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

  trackByState = (_: number, g: { state: string }): string => g.state;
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

  load(done?: () => void, silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.api.getByMonth(this.year, this.month).subscribe({
      next: rows => {
        if (seq === this.loadSeq) {
          this.bills = rows as unknown as AgendaBill[];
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
    this.editing = null;
    this.fName = '';
    this.fAmount = '';
    this.fDate = defaultBillDate(this.year, this.month, this.today);
    this.fCategory = '';
    this.fRepeat = false;
    this.fPaid = false;
    this.openForm();
  }

  editSelected(): void {
    const bill = this.selected;
    if (!bill) return;
    this.editing = bill;
    this.fName = bill.name;
    this.fAmount = formatAmountInput(String(Math.round(bill.amount)));
    this.fDate = `${bill.year}-${String(bill.month).padStart(2, '0')}-${String(bill.dueDay).padStart(2, '0')}`;
    this.fCategory = billCategory(bill)?._id ?? '';
    this.fRepeat = bill.isRecurring;
    this.fPaid = bill.status === 'paid';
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
    };
    const editing = this.editing;
    this.busy = true;
    this.serverError = '';
    const request = editing ? this.api.update(editing._id, body as Partial<BillItem>) : this.api.create(body as Partial<BillItem>);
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

  private notice(text: string): void {
    this.ok = text;
    this.errorMsg = '';
  }

  dismissNotice(): void {
    this.ok = '';
    this.errorMsg = '';
  }
}

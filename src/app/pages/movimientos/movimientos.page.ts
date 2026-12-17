import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Observable, forkJoin } from 'rxjs';
import { Category, MONTH_NAMES } from '../../core/models';
import { CategoriesService } from '../../core/services/categories.service';
import { ExpensesService } from '../../core/services/expenses.service';
import { IncomesService } from '../../core/services/incomes.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  MAX_DESCRIPTION,
  MAX_NOTES,
  MovementFormErrors,
  MovementKind,
  MovementRow,
  categoryRef,
  dateKey,
  filterMovements,
  formatAmountInput,
  formatMoney,
  formatSigned,
  groupByDate,
  hasErrors,
  movementKpis,
  parseAmount,
  shiftMonth,
  todayKey,
  validateMovement,
} from '../../core/utils/movements';

type Sheet = 'actions' | 'confirm' | 'form' | null;

interface MovementsApi {
  getAll(year?: number, month?: number): Observable<unknown[]>;
  create(data: object): Observable<unknown>;
  update(id: string, data: object): Observable<unknown>;
  delete(id: string): Observable<void>;
}

interface Copy {
  title: string; subtitle: string; newLabel: string; noun: string; helpNew: string;
  placeholder: string; saveNew: string; deleteTitle: string;
}

const COPY: Record<MovementKind, Copy> = {
  expense: {
    title: 'Gastos',
    subtitle: 'Todo lo que salió de tus cuentas este mes.',
    newLabel: 'Nuevo gasto',
    noun: 'gasto',
    helpNew: 'Registra un gasto del día a día. Los pagos fijos van en la agenda.',
    placeholder: 'Ej: Mercado semanal',
    saveNew: 'Guardar gasto',
    deleteTitle: '¿Eliminar este gasto?',
  },
  income: {
    title: 'Ingresos',
    subtitle: 'Todo el dinero que entró este mes.',
    newLabel: 'Nuevo ingreso',
    noun: 'ingreso',
    helpNew: 'Registra dinero que recibiste: salario, pagos de clientes, ventas.',
    placeholder: 'Ej: Pago de cliente',
    saveNew: 'Guardar ingreso',
    deleteTitle: '¿Eliminar este ingreso?',
  },
};

/**
 * Gastos e ingresos (§4, móvil). Lista del mes por día, KPIs, búsqueda y chips de categoría.
 * Tocar una fila abre una hoja con Editar / Eliminar; el formulario y la confirmación también
 * son hojas inferiores. El "+" central de las pestañas llega con `?nuevo=1`.
 */
@Component({
  selector: 'app-movimientos',
  templateUrl: './movimientos.page.html',
  styleUrls: ['./movimientos.page.scss'],
  standalone: false,
})
export class MovimientosPage implements OnInit, OnDestroy {
  @ViewChild('amountInput') amountInput?: ElementRef<HTMLInputElement>;

  kind: MovementKind = 'expense';
  copy: Copy = COPY.expense;
  private api!: MovementsApi;

  readonly maxDescription = MAX_DESCRIPTION;
  readonly maxNotes = MAX_NOTES;
  readonly formatMoney = formatMoney;
  readonly formatSigned = formatSigned;

  private readonly now = new Date();
  year = this.now.getFullYear();
  month = this.now.getMonth() + 1;

  rows: MovementRow[] = [];
  activeCategories: Category[] = [];
  loading = true;
  loadFailed = false;
  private loadSeq = 0;
  private categoriesReady = false;
  private pendingNew = false;
  private querySub?: Subscription;

  query = '';
  categoryFilter = '';

  sheet: Sheet = null;
  selected: MovementRow | null = null;
  editing: MovementRow | null = null;
  busy = false;
  ok = '';
  errorMsg = '';

  fAmount = '';
  fDescription = '';
  fDate = todayKey();
  fCategory = '';
  fNotes = '';
  tried = false;
  serverError = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly title: Title,
    private readonly categoriesApi: CategoriesService,
    private readonly expenses: ExpensesService,
    private readonly incomes: IncomesService,
  ) {}

  ngOnInit(): void {
    const data = { ...this.route.parent?.snapshot.data, ...this.route.snapshot.data };
    this.kind = data['kind'] === 'income' ? 'income' : 'expense';
    this.copy = COPY[this.kind];
    this.api = (this.kind === 'income' ? this.incomes : this.expenses) as unknown as MovementsApi;
    this.title.setTitle(`${this.copy.title} · Control Financiero`);
    this.watchNewParam();
  }

  ngOnDestroy(): void {
    this.querySub?.unsubscribe();
  }

  /** Se ejecuta cada vez que la pestaña se muestra. */
  ionViewWillEnter(): void {
    this.load();
  }

  /** El "+" central llega con `?nuevo=1`, también cuando la pestaña ya está activa. */
  private watchNewParam(): void {
    this.querySub = this.route.queryParamMap.subscribe(params => {
      if (!params.has('nuevo')) return;
      this.pendingNew = true;
      this.flushPendingNew();
      void this.router.navigate([], { queryParams: { nuevo: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }

  private flushPendingNew(): void {
    if (!this.pendingNew || !this.categoriesReady) return;
    this.pendingNew = false;
    this.openNew();
  }

  /** Para `*ngFor`: sin esto, los getters recrean el DOM (y el foco) en cada ciclo. */
  trackByKey = (_: number, item: { key: string }): string => item.key;
  trackById = (_: number, item: { id: string }): string => item.id;
  trackByRow = (_: number, item: MovementRow): string => item._id;

  get monthLabel(): string {
    return `${MONTH_NAMES[this.month - 1]} ${this.year}`;
  }

  get kpis() {
    return movementKpis(this.rows, this.year, this.month);
  }

  get groups() {
    return groupByDate(filterMovements(this.rows, this.query, this.categoryFilter));
  }

  get filtering(): boolean {
    return !!this.query.trim() || !!this.categoryFilter;
  }

  get filterOptions(): { id: string; name: string }[] {
    const byId = new Map<string, string>();
    for (const c of this.activeCategories) byId.set(c._id, c.name);
    for (const r of this.rows) {
      const c = categoryRef(r);
      byId.set(c._id, c.name);
    }
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  /** Activas, más la categoría actual del movimiento que se edita si ya está inactiva. */
  get formCategories(): { id: string; name: string }[] {
    const list = this.activeCategories.map(c => ({ id: c._id, name: c.name }));
    const current = this.editing ? categoryRef(this.editing) : null;
    if (current && !list.some(c => c.id === current._id)) list.push({ id: current._id, name: `${current.name} (inactiva)` });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  get errors(): MovementFormErrors {
    return validateMovement({
      amount: this.fAmount,
      description: this.fDescription,
      date: this.fDate,
      categoryId: this.fCategory,
      notes: this.fNotes,
    });
  }

  load(done?: () => void, silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    forkJoin({
      rows: this.api.getAll(this.year, this.month),
      categories: this.categoriesApi.getActive(this.kind),
    }).subscribe({
      next: ({ rows, categories }) => {
        if (seq !== this.loadSeq) {
          done?.();
          return;
        }
        this.rows = rows as MovementRow[];
        this.activeCategories = categories;
        this.categoriesReady = true;
        this.loading = false;
        done?.();
        this.flushPendingNew();
      },
      error: () => {
        if (seq !== this.loadSeq) {
          done?.();
          return;
        }
        this.loadFailed = true;
        this.loading = false;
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

  pickCategory(id: string): void {
    this.categoryFilter = this.categoryFilter === id ? '' : id;
  }

  clearFilters(): void {
    this.query = '';
    this.categoryFilter = '';
  }

  // ── Hojas ───────────────────────────────────────────────────────────
  openActions(row: MovementRow): void {
    this.selected = row;
    this.sheet = 'actions';
  }

  closeSheet(): void {
    if (this.busy) return;
    this.sheet = null;
  }

  openNew(): void {
    this.editing = null;
    this.fAmount = '';
    this.fDescription = '';
    const sameMonth = this.year === this.now.getFullYear() && this.month === this.now.getMonth() + 1;
    this.fDate = sameMonth ? todayKey() : `${this.year}-${String(this.month).padStart(2, '0')}-01`;
    this.fCategory = this.activeCategories[0]?._id ?? '';
    this.fNotes = '';
    this.openForm();
  }

  editSelected(): void {
    const row = this.selected;
    if (!row) return;
    this.editing = row;
    this.fAmount = formatAmountInput(String(Math.round(row.amount)));
    this.fDescription = row.description;
    this.fDate = dateKey(row.date);
    this.fCategory = categoryRef(row)._id;
    this.fNotes = row.notes ?? '';
    this.openForm();
  }

  private openForm(): void {
    this.tried = false;
    this.serverError = '';
    this.sheet = 'form';
    // Si la hoja ya estaba abierta (venimos de las acciones), el foco se perdió con el botón.
    setTimeout(() => this.focusAmount(), 350);
  }

  focusAmount(): void {
    this.amountInput?.nativeElement.focus();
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
    if (hasErrors(this.errors)) return;
    const body = {
      amount: parseAmount(this.fAmount),
      description: this.fDescription.trim(),
      date: this.fDate,
      categoryId: this.fCategory,
      notes: this.fNotes.trim(),
    };
    const editing = this.editing;
    this.busy = true;
    this.serverError = '';
    const request = editing ? this.api.update(editing._id, body) : this.api.create(body);
    request.subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        const noun = this.copy.noun[0].toUpperCase() + this.copy.noun.slice(1);
        this.notice(`${noun} ${editing ? 'actualizado' : 'guardado'}: ${body.description} por ${formatMoney(body.amount)}.`);
        const [y, m] = body.date.split('-').map(Number);
        this.year = y;
        this.month = m;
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
    const row = this.selected;
    if (!row || this.busy) return;
    this.busy = true;
    this.api.delete(row._id).subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        const noun = this.copy.noun[0].toUpperCase() + this.copy.noun.slice(1);
        this.notice(`${noun} eliminado: ${row.description}.`);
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

  private notice(text: string): void {
    this.ok = text;
    this.errorMsg = '';
  }

  dismissNotice(): void {
    this.ok = '';
    this.errorMsg = '';
  }

  categoryName(row: MovementRow): string {
    return categoryRef(row).name;
  }

  categoryColor(row: MovementRow): string {
    return categoryRef(row).color ?? '#5B6B65';
  }

  initial(row: MovementRow): string {
    return (this.categoryName(row).trim().charAt(0) || '?').toUpperCase();
  }
}

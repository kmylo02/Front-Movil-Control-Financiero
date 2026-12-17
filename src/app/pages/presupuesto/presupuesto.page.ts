import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Category, MONTH_NAMES, MonthlySummary } from '../../core/models';
import { BudgetsService } from '../../core/services/budgets.service';
import { CategoriesService } from '../../core/services/categories.service';
import { ReportsService } from '../../core/services/reports.service';
import { dayRef } from '../../core/utils/agenda';
import { apiErrorMessage } from '../../core/utils/api-error';
import { BudgetLine, BudgetRow, budgetHeadline, budgetRows, daysLeft, daysLeftText, validateLimit } from '../../core/utils/budget';
import { formatAmountInput, formatMoney, parseAmount } from '../../core/utils/movements';

type Sheet = 'form' | 'confirm' | null;

/**
 * Presupuesto (§5): límite del mes editable en el encabezado, barra de gastado y proyectado
 * (gastado + pendiente de la agenda) y límites por categoría con su estado en texto.
 */
@Component({
  selector: 'app-presupuesto',
  templateUrl: './presupuesto.page.html',
  styleUrls: ['./presupuesto.page.scss'],
  standalone: false,
})
export class PresupuestoPage implements OnInit {
  @ViewChild('catSelect') catSelect?: ElementRef<HTMLSelectElement>;

  readonly formatMoney = formatMoney;

  today = dayRef();
  summary: MonthlySummary | null = null;
  categories: Category[] = [];
  loading = true;
  loadFailed = false;
  private loadSeq = 0;

  limitText = '';
  limitError = '';
  savingLimit = false;
  limitSaved = false;

  sheet: Sheet = null;
  editing: BudgetRow | null = null;
  fCat = '';
  fLimit = '';
  tried = false;
  busy = false;
  serverError = '';
  ok = '';
  errorMsg = '';

  constructor(
    private readonly budgetsApi: BudgetsService,
    private readonly reportsApi: ReportsService,
    private readonly categoriesApi: CategoriesService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Presupuesto · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.categoriesApi.getActive('expense').subscribe({
      next: list => (this.categories = list),
      error: () => (this.errorMsg = 'No pudimos cargar las categorías. Recarga para agregar límites.'),
    });
    this.load(this.summary !== null);
  }

  get subtitle(): string {
    const label = `${MONTH_NAMES[this.today.month - 1]} ${this.today.year}`;
    const left = daysLeftText(daysLeft(this.today.year, this.today.month, this.today));
    return left ? `${label} · ${left}` : label;
  }
  get savedLimit(): number {
    return this.summary?.budget.budget?.totalLimit ?? 0;
  }
  get hasBudget(): boolean {
    return this.summary?.budget.budget != null;
  }
  get showHeadline(): boolean {
    return this.hasBudget || parseAmount(this.limitText) > 0;
  }
  /** Con el límite escrito en pantalla: todo se recalcula al instante. */
  get headline() {
    const typed = parseAmount(this.limitText);
    return budgetHeadline(typed > 0 ? typed : this.savedLimit, this.summary?.budget.totalSpent ?? 0, this.summary?.budget.totalPending ?? 0);
  }
  get rows(): BudgetRow[] {
    return budgetRows((this.summary?.budget.categoryBreakdown ?? []) as unknown as BudgetLine[]);
  }
  get catError(): string {
    return this.fCat ? '' : 'Elige una categoría.';
  }
  get amountError(): string {
    return validateLimit(this.fLimit);
  }
  /** Categorías de gasto activas sin límite todavía (al editar, la propia). */
  get available(): { id: string; name: string }[] {
    const used = new Set(this.rows.map(r => r.id));
    const own = this.editing?.id;
    return this.categories
      .filter(c => !used.has(c._id) || c._id === own)
      .map(c => ({ id: c._id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  trackById = (_: number, r: BudgetRow) => r.id;
  trackByCat = (_: number, c: { id: string }) => c.id;

  load(silent = false): void {
    const seq = ++this.loadSeq;
    this.today = dayRef();
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.reportsApi.getMonthly(this.today.year, this.today.month).subscribe({
      next: s => {
        if (seq !== this.loadSeq) return;
        this.summary = s;
        const saved = s.budget.budget?.totalLimit;
        this.limitText = saved ? formatAmountInput(String(Math.round(saved))) : '';
        this.loading = false;
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.loading = false;
        if (silent) this.errorMsg = 'No pudimos actualizar el presupuesto. Revisa tu conexión.';
        else this.loadFailed = true;
      },
    });
  }

  refresh(event: Event): void {
    this.load(true);
    setTimeout(() => (event as CustomEvent).detail.complete(), 400);
  }

  // ── Límite total ────────────────────────────────────────────────────
  onLimitInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.limitText = formatAmountInput(input.value);
    input.value = this.limitText;
    this.limitError = '';
    this.limitSaved = false;
  }

  /** Se guarda al salir del campo o con Enter. */
  commitLimit(): void {
    if (this.savingLimit) return;
    if (!this.limitText && !this.hasBudget) return;
    this.limitError = validateLimit(this.limitText);
    if (this.limitError) return;
    const value = parseAmount(this.limitText);
    if (value === this.savedLimit) return;
    this.savingLimit = true;
    this.budgetsApi.upsert({ year: this.today.year, month: this.today.month, totalLimit: value }).subscribe({
      next: () => {
        this.savingLimit = false;
        this.limitSaved = true;
        this.load(true);
      },
      error: (err: unknown) => {
        this.savingLimit = false;
        this.limitError = apiErrorMessage(err, 'No pudimos guardar el límite. Intenta de nuevo.');
      },
    });
  }

  // ── Límites por categoría ───────────────────────────────────────────
  closeSheet(): void {
    if (!this.busy) this.sheet = null;
  }

  openNew(): void {
    this.editing = null;
    this.fCat = '';
    this.fLimit = '';
    this.openForm();
  }

  openEdit(row: BudgetRow): void {
    this.editing = row;
    this.fCat = row.id;
    this.fLimit = formatAmountInput(String(Math.round(row.limit)));
    this.openForm();
  }

  private openForm(): void {
    this.tried = false;
    this.serverError = '';
    this.sheet = 'form';
  }

  focusFirst(): void {
    this.catSelect?.nativeElement.focus();
  }

  onFormLimit(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.fLimit = formatAmountInput(input.value);
    input.value = this.fLimit;
    this.serverError = '';
  }

  save(event: Event): void {
    event.preventDefault();
    if (this.busy || this.savingLimit) return;
    this.tried = true;
    if (this.catError || this.amountError) return;
    const others = this.rows.filter(r => r.id && r.id !== this.fCat);
    this.submit(
      [...others.map(r => ({ categoryId: r.id, limit: r.limit })), { categoryId: this.fCat, limit: parseAmount(this.fLimit) }],
      this.editing ? 'Límite actualizado.' : 'Límite agregado.',
    );
  }

  askRemove(): void {
    if (this.editing && !this.busy) this.sheet = 'confirm';
  }

  confirmRemove(): void {
    const row = this.editing;
    if (!row || this.busy) return;
    this.submit(
      this.rows.filter(r => r.id && r.id !== row.id).map(r => ({ categoryId: r.id, limit: r.limit })),
      'Límite quitado.',
    );
  }

  private submit(categoryLimits: { categoryId: string; limit: number }[], done: string): void {
    this.busy = true;
    this.serverError = '';
    this.budgetsApi
      .upsert({ year: this.today.year, month: this.today.month, totalLimit: this.savedLimit, categoryLimits })
      .subscribe({
        next: () => {
          this.busy = false;
          this.sheet = null;
          this.ok = done;
          this.errorMsg = '';
          this.load(true);
        },
        error: (err: unknown) => {
          this.busy = false;
          this.serverError = apiErrorMessage(err, 'No pudimos guardar. Intenta de nuevo.');
          if (this.sheet === 'confirm') this.sheet = 'form';
        },
      });
  }

  dismissNotice(): void {
    this.ok = '';
    this.errorMsg = '';
  }
}

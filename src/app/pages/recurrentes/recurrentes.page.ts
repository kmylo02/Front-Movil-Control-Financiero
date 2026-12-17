import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { forkJoin } from 'rxjs';
import { Category, Recurring } from '../../core/models';
import { CategoriesService } from '../../core/services/categories.service';
import { RecurringBody, RecurringService } from '../../core/services/recurring.service';
import { apiErrorMessage } from '../../core/utils/api-error';
import { formatAmountInput, formatMoney, parseAmount } from '../../core/utils/movements';
import {
  MAX_RULE_NAME,
  RULE_MODES,
  RULE_TYPE_LABEL,
  RuleFormErrors,
  RuleMode,
  RuleRow,
  RuleTab,
  RuleType,
  dayText,
  hasRuleErrors,
  modeLabel,
  ruleCategory,
  ruleCategoryId,
  ruleCounts,
  ruleTotals,
  validateRule,
  visibleRules,
} from '../../core/utils/recurring';

type Sheet = 'form' | null;

/**
 * Recurrentes (§5.4): las reglas que llenan la agenda cada mes. KPIs de lo fijo, pestañas por
 * tipo, interruptor activo/pausado por regla; tocar una regla abre la hoja de edición.
 * Las reglas no se borran: se pausan.
 */
@Component({
  selector: 'app-recurrentes',
  templateUrl: './recurrentes.page.html',
  styleUrls: ['./recurrentes.page.scss'],
  standalone: false,
})
export class RecurrentesPage implements OnInit {
  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  readonly formatMoney = formatMoney;
  readonly dayText = dayText;
  readonly modeLabel = modeLabel;
  readonly modes = RULE_MODES;
  readonly typeLabel = RULE_TYPE_LABEL;
  readonly types: readonly RuleType[] = ['expense', 'income'];
  readonly maxName = MAX_RULE_NAME;

  rules: RuleRow[] = [];
  expenseCats: Category[] = [];
  incomeCats: Category[] = [];
  loading = true;
  loadFailed = false;
  private loadSeq = 0;

  tab: RuleTab = 'all';
  busyId: string | null = null;

  sheet: Sheet = null;
  editing: RuleRow | null = null;
  busy = false;
  ok = '';
  errorMsg = '';

  fType: RuleType = 'expense';
  fName = '';
  fAmount = '';
  fDay = '1';
  fCategory = '';
  fMode: RuleMode = 'auto';
  tried = false;
  serverError = '';

  constructor(
    private readonly api: RecurringService,
    private readonly categoriesApi: CategoriesService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Recurrentes · Control Financiero');
  }

  ionViewWillEnter(): void {
    forkJoin({ e: this.categoriesApi.getActive('expense'), i: this.categoriesApi.getActive('income') }).subscribe({
      next: ({ e, i }) => {
        this.expenseCats = e;
        this.incomeCats = i;
      },
      error: () => (this.errorMsg = 'No pudimos cargar las categorías. Recarga para elegir una.'),
    });
    this.load(this.rules.length > 0);
  }

  get totals() {
    return ruleTotals(this.rules);
  }
  get tabs(): { value: RuleTab; label: string; count: number }[] {
    const c = ruleCounts(this.rules);
    return [
      { value: 'all', label: 'Todas', count: c.all },
      { value: 'expense', label: 'Gastos', count: c.expense },
      { value: 'income', label: 'Ingresos', count: c.income },
    ];
  }
  get visible(): RuleRow[] {
    return visibleRules(this.rules, this.tab);
  }
  get errors(): RuleFormErrors {
    return validateRule({ name: this.fName, amount: this.fAmount, day: this.fDay, categoryId: this.fCategory });
  }
  /** Categorías activas del tipo elegido, más la actual de la regla si ya está inactiva. */
  get formCategories(): { id: string; name: string }[] {
    const source = this.fType === 'income' ? this.incomeCats : this.expenseCats;
    const list = source.map(c => ({ id: c._id, name: c.name }));
    const current = this.editing && this.editing.type === this.fType ? ruleCategory(this.editing) : null;
    if (current && !list.some(c => c.id === current._id)) list.push({ id: current._id, name: `${current.name} (inactiva)` });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  get emptyHeading(): string {
    if (this.tab === 'expense') return 'Aún no tienes gastos recurrentes';
    if (this.tab === 'income') return 'Aún no tienes ingresos recurrentes';
    return 'Aún no tienes recurrentes';
  }

  trackById = (_: number, r: RuleRow) => r._id;
  trackByValue = (_: number, t: { value: string }) => t.value;
  trackByCat = (_: number, c: { id: string }) => c.id;

  catName(rule: RuleRow): string {
    return ruleCategory(rule)?.name ?? 'Sin categoría';
  }

  load(silent = false): void {
    const seq = ++this.loadSeq;
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.api.getAll().subscribe({
      next: rows => {
        if (seq !== this.loadSeq) return;
        this.rules = rows as unknown as RuleRow[];
        this.loading = false;
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.loading = false;
        if (silent) this.errorMsg = 'No pudimos actualizar los recurrentes. Revisa tu conexión.';
        else this.loadFailed = true;
      },
    });
  }

  refresh(event: Event): void {
    this.load(true);
    setTimeout(() => (event as CustomEvent).detail.complete(), 400);
  }

  // ── Pausar / activar ────────────────────────────────────────────────
  setActive(rule: RuleRow): void {
    if (this.busyId) return;
    const isActive = !rule.isActive;
    this.busyId = rule._id;
    this.api.setStatus(rule._id, isActive).subscribe({
      next: () => {
        this.busyId = null;
        this.rules = this.rules.map(r => (r._id === rule._id ? { ...r, isActive } : r));
      },
      error: (err: unknown) => {
        this.busyId = null;
        this.errorMsg = apiErrorMessage(err, isActive ? 'No se pudo activar.' : 'No se pudo pausar.');
        this.ok = '';
      },
    });
  }

  // ── Hoja de crear / editar ──────────────────────────────────────────
  closeSheet(): void {
    if (!this.busy) this.sheet = null;
  }

  openNew(): void {
    this.editing = null;
    this.fType = this.tab === 'income' ? 'income' : 'expense';
    this.fName = '';
    this.fAmount = '';
    this.fDay = '1';
    this.fCategory = '';
    this.fMode = 'auto';
    this.openForm();
  }

  openEdit(rule: RuleRow): void {
    this.editing = rule;
    this.fType = rule.type;
    this.fName = rule.name;
    this.fAmount = formatAmountInput(String(Math.round(rule.amount)));
    this.fDay = String(rule.dayOfMonth);
    this.fCategory = ruleCategoryId(rule);
    this.fMode = rule.mode;
    this.openForm();
  }

  private openForm(): void {
    this.tried = false;
    this.serverError = '';
    this.sheet = 'form';
  }

  focusName(): void {
    this.nameInput?.nativeElement.focus();
  }

  pickType(type: RuleType): void {
    if (this.fType === type) return;
    this.fType = type;
    // La categoría de un tipo no sirve para el otro.
    this.fCategory = '';
    this.serverError = '';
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
    if (hasRuleErrors(this.errors)) return;

    const body: RecurringBody = {
      name: this.fName.trim(),
      amount: parseAmount(this.fAmount),
      categoryId: this.fCategory,
      type: this.fType,
      mode: this.fMode,
      dayOfMonth: Number(this.fDay),
    };
    const editing = this.editing;
    this.busy = true;
    this.serverError = '';
    const request = editing ? this.api.update(editing._id, body) : this.api.create(body);
    request.subscribe({
      next: (saved: Recurring) => {
        this.busy = false;
        this.sheet = null;
        this.ok = editing
          ? `${saved.name} actualizado. Aplica a lo que se genere de aquí en adelante.`
          : `${saved.name} creado por ${formatMoney(saved.amount)}.`;
        this.errorMsg = '';
        this.load(true);
      },
      error: (err: unknown) => {
        this.busy = false;
        this.serverError = apiErrorMessage(err, 'No pudimos guardar. Intenta de nuevo.');
      },
    });
  }

  dismissNotice(): void {
    this.ok = '';
    this.errorMsg = '';
  }
}

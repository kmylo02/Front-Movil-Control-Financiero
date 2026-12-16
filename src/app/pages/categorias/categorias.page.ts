import { Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { CategoriesService } from '../../core/services/categories.service';
import { Category } from '../../core/models';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  CATEGORY_COLORS,
  CATEGORY_TYPE_LABEL,
  CategoryKind,
  StatusTab,
  countByStatus,
  initialOf,
  isActive,
  nameTaken,
  usesText,
  visibleCategories,
} from '../../core/utils/categories';

type Sheet = 'actions' | 'confirm' | 'form' | null;

const MAX_NAME = 40;

/**
 * Categorías (§4, móvil). No se borran: se inactivan. Tocar una fila abre una hoja con
 * Editar / Inactivar o Reactivar. Las categorías base solo se pueden inactivar.
 */
@Component({
  selector: 'app-categorias',
  templateUrl: './categorias.page.html',
  styleUrls: ['./categorias.page.scss'],
  standalone: false,
})
export class CategoriasPage implements OnDestroy {
  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  readonly typeLabel = CATEGORY_TYPE_LABEL;
  readonly maxName = MAX_NAME;
  readonly usesText = usesText;
  readonly initialOf = initialOf;
  readonly isActive = isActive;
  readonly typeOptions: { value: CategoryKind; label: string }[] = [
    { value: 'expense', label: 'Gasto' },
    { value: 'income', label: 'Ingreso' },
    { value: 'both', label: 'Ambos' },
  ];

  categories: Category[] = [];
  loading = true;
  loadFailed = false;
  status: StatusTab = 'active';

  sheet: Sheet = null;
  selected: Category | null = null;
  editing: Category | null = null;
  busy = false;
  ok = '';
  /** Error de una acción (se anuncia como alerta, aparte del aviso de éxito). */
  errorMsg = '';

  fName = '';
  fType: CategoryKind = 'expense';
  fColor: string = CATEGORY_COLORS[0].hex;
  tried = false;
  serverError = '';

  private okTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private api: CategoriesService,
    title: Title,
  ) {
    title.setTitle('Categorías · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.okTimer);
  }

  load(done?: () => void): void {
    // Solo muestra "Cargando" si aún no hay nada que mostrar (no al refrescar tras un cambio).
    if (!done && this.categories.length === 0) this.loading = true;
    this.loadFailed = false;
    this.api.getAll().subscribe({
      next: list => {
        this.categories = list;
        this.loading = false;
        done?.();
      },
      error: () => {
        this.loading = false;
        this.loadFailed = true;
        done?.();
      },
    });
  }

  get counts(): { active: number; inactive: number } {
    return countByStatus(this.categories);
  }

  get visible(): Category[] {
    return visibleCategories(this.categories, this.status, 'all', '');
  }

  get emptyText(): string {
    return this.status === 'inactive' ? 'No tienes categorías inactivas.' : 'Todavía no tienes categorías.';
  }

  /** Con movimientos el tipo ya no se puede cambiar (§5.3). */
  get typeLocked(): boolean {
    return (this.editing?.usageCount ?? 0) > 0;
  }

  get nameClean(): string {
    return this.fName.trim();
  }

  get nameError(): string {
    const name = this.nameClean;
    if (!name) return 'Escribe un nombre.';
    if (name.length < 2) return 'El nombre debe tener al menos 2 caracteres.';
    if (name.length > MAX_NAME) return `El nombre no puede pasar de ${MAX_NAME} caracteres.`;
    if (nameTaken(this.categories, name, this.editing?._id)) {
      return 'Ya existe una categoría con ese nombre (revisa también las inactivas).';
    }
    return '';
  }

  /** Si trae un color anterior al rediseño, se ofrece junto a los 8 de la paleta. */
  get swatches(): { hex: string; name: string }[] {
    const current = this.fColor.toUpperCase();
    return CATEGORY_COLORS.some(c => c.hex === current)
      ? [...CATEGORY_COLORS]
      : [{ hex: this.fColor, name: 'Color actual' }, ...CATEGORY_COLORS];
  }

  isColor(hex: string): boolean {
    return this.fColor.toUpperCase() === hex.toUpperCase();
  }

  // ── Hoja de opciones ────────────────────────────────────────────────
  openActions(cat: Category): void {
    this.selected = cat;
    this.sheet = 'actions';
  }

  closeSheet(): void {
    this.sheet = null;
    this.selected = null;
    this.editing = null;
  }

  // ── Crear / editar ──────────────────────────────────────────────────
  openNew(): void {
    this.editing = null;
    this.fName = '';
    this.fType = 'expense';
    this.fColor = CATEGORY_COLORS[0].hex;
    this.openForm();
  }

  editSelected(): void {
    const cat = this.selected;
    if (!cat || cat.isDefault) return;
    this.editing = cat;
    this.fName = cat.name;
    this.fType = cat.type;
    this.fColor = cat.color;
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

  pickType(type: CategoryKind): void {
    if (!this.typeLocked) this.fType = type;
  }

  save(event: Event): void {
    event.preventDefault();
    if (this.busy) return;
    this.tried = true;
    if (this.nameError) return;

    const body = { name: this.nameClean, type: this.fType, color: this.fColor };
    const editing = this.editing;
    this.busy = true;
    this.serverError = '';
    const request = editing ? this.api.update(editing._id, body) : this.api.create(body);
    request.subscribe({
      next: saved => {
        this.busy = false;
        this.sheet = null;
        this.editing = null;
        if (!editing) this.status = 'active';
        this.notify(`Categoría «${saved.name}» ${editing ? 'actualizada' : 'creada'}.`);
        this.load();
      },
      error: (err: unknown) => {
        this.busy = false;
        this.serverError = apiErrorMessage(err, 'No pudimos guardar la categoría. Intenta de nuevo.');
      },
    });
  }

  // ── Inactivar / reactivar ───────────────────────────────────────────
  askInactivate(): void {
    this.sheet = 'confirm';
  }

  confirmInactivate(): void {
    if (this.selected) this.changeStatus(this.selected, false);
  }

  reactivateSelected(): void {
    if (this.selected) this.changeStatus(this.selected, true);
  }

  private changeStatus(cat: Category, active: boolean): void {
    if (this.busy) return;
    this.busy = true;
    this.api.setActive(cat._id, active).subscribe({
      next: () => {
        this.busy = false;
        this.sheet = null;
        this.selected = null;
        this.notify(
          active
            ? `Categoría «${cat.name}» reactivada. Ya aparece de nuevo en los formularios.`
            : `Categoría «${cat.name}» inactivada. La encuentras en Inactivas.`,
        );
        this.load();
      },
      error: (err: unknown) => {
        this.busy = false;
        this.sheet = null;
        this.selected = null;
        this.fail(apiErrorMessage(err, 'No se pudo cambiar la categoría. Intenta de nuevo.'));
      },
    });
  }

  dismissOk(): void {
    this.ok = '';
    this.errorMsg = '';
    clearTimeout(this.okTimer);
  }

  private fail(text: string): void {
    this.ok = '';
    this.errorMsg = text;
    clearTimeout(this.okTimer);
  }

  private notify(text: string): void {
    this.errorMsg = '';
    this.ok = text;
    clearTimeout(this.okTimer);
    this.okTimer = setTimeout(() => (this.ok = ''), 6000);
  }
}

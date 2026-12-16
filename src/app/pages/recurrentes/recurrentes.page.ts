import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AlertController, LoadingController, ToastController } from '@ionic/angular';
import { forkJoin } from 'rxjs';
import { RecurringService } from '../../core/services/recurring.service';
import { CategoriesService } from '../../core/services/categories.service';
import { BillItemsService } from '../../core/services/bill-items.service';
import { Recurring, Category, BillItem, MONTH_NAMES } from '../../core/models';

@Component({
  selector: 'app-recurrentes',
  templateUrl: './recurrentes.page.html',
  styleUrls: ['./recurrentes.page.scss'],
  standalone: false,
})
export class RecurrentesPage implements OnInit {
  recurrentes:    Recurring[] = [];
  pending:        Recurring[] = [];
  categories:     Category[]  = [];
  recurringBills: BillItem[]  = [];
  isLoading = true;

  today        = new Date();
  currentYear  = this.today.getFullYear();
  currentMonth = this.today.getMonth() + 1;
  todayDay     = this.today.getDate();

  dayFilter: number | null = null;
  showModal  = false;
  editingId: string | null = null;
  form!: FormGroup;
  selectedSegment = 'lista';

  modes = [
    { value: 'auto',     label: 'Automático', icon: 'flash-outline',     desc: 'Se genera el día 1 del mes' },
    { value: 'manual',   label: 'Manual',     icon: 'hand-left-outline', desc: 'Confirmas cada mes' },
    { value: 'template', label: 'Plantilla',  icon: 'copy-outline',      desc: 'Copias y ajustas el monto' },
  ];

  // ── Month navigation ───────────────────────────
  get monthName() { return MONTH_NAMES[this.currentMonth - 1]; }

  changeMonth(dir: number) {
    this.currentMonth += dir;
    if (this.currentMonth > 12) { this.currentMonth = 1;  this.currentYear++; }
    if (this.currentMonth < 1)  { this.currentMonth = 12; this.currentYear--; }
    this.dayFilter = null;
    this.loadData();
  }

  // ── Day filter + sorted bills ──────────────────
  get activeDays(): number[] {
    return [...new Set(this.recurringBills.map(b => b.dueDay))].sort((a, b) => a - b);
  }

  get filteredBills(): BillItem[] {
    const base = this.dayFilter
      ? this.recurringBills.filter(b => b.dueDay === this.dayFilter)
      : this.recurringBills;
    const pending = base.filter(b => b.status === 'pending').sort((a, b) => a.dueDay - b.dueDay);
    const paid    = base.filter(b => b.status === 'paid').sort((a, b) => a.dueDay - b.dueDay);
    return [...pending, ...paid];
  }

  // ── KPI getters (driven by filteredBills) ──────
  get billsPendingList()  { return this.filteredBills.filter(b => b.status === 'pending'); }
  get billsPaidList()     { return this.filteredBills.filter(b => b.status === 'paid'); }
  get billsTotal()        { return this.filteredBills.reduce((s, b) => s + b.amount, 0); }
  get billsTotalPending() { return this.billsPendingList.reduce((s, b) => s + b.amount, 0); }
  get billsTotalPaid()    { return this.billsPaidList.reduce((s, b) => s + b.amount, 0); }
  get billsPercent()      { return this.billsTotal > 0 ? Math.round((this.billsTotalPaid / this.billsTotal) * 100) : 0; }

  isOverdue(b: BillItem)  {
    return b.status === 'pending'
      && this.currentYear === this.today.getFullYear()
      && this.currentMonth === this.today.getMonth() + 1
      && b.dueDay < this.todayDay;
  }
  isDueToday(b: BillItem) {
    return b.status === 'pending'
      && this.currentYear === this.today.getFullYear()
      && this.currentMonth === this.today.getMonth() + 1
      && b.dueDay === this.todayDay;
  }

  constructor(
    private recurringService:  RecurringService,
    private categoriesService: CategoriesService,
    private billItemsService:  BillItemsService,
    private fb:         FormBuilder,
    private alertCtrl:  AlertController,
    private loadingCtrl: LoadingController,
    private toastCtrl:  ToastController,
  ) {}

  ngOnInit()        { this.buildForm(); this.loadData(); }
  ionViewWillEnter(){ this.loadData(); }

  get filteredCategories(): Category[] {
    const t = this.form?.get('type')?.value || 'expense';
    return this.categories.filter(c => c.type === t || c.type === 'both');
  }

  buildForm() {
    this.form = this.fb.group({
      name:       ['', Validators.required],
      amount:     [null, [Validators.required, Validators.min(0.01)]],
      categoryId: ['', Validators.required],
      mode:       ['manual', Validators.required],
      dayOfMonth: [1, [Validators.required, Validators.min(1), Validators.max(31)]],
      type:       ['expense', Validators.required],
      isActive:   [true],
      notes:      [''],
    });
  }

  loadData() {
    this.isLoading = true;
    forkJoin({
      all:        this.recurringService.getAll(),
      pending:    this.recurringService.getPending(),
      categories: this.categoriesService.getActive(),
      bills:      this.billItemsService.getByMonth(this.currentYear, this.currentMonth),
    }).subscribe({
      next: ({ all, pending, categories, bills }) => {
        this.recurrentes    = all;
        this.pending        = pending;
        this.categories     = categories;
        this.recurringBills = bills.filter(b => b.isRecurring);
        this.isLoading      = false;
      },
      error: () => { this.isLoading = false; },
    });
  }

  async quickNewCategory(): Promise<void> {
    const currentType = (this.form.get('type')?.value || 'expense') as 'expense' | 'income';
    const alert = await this.alertCtrl.create({
      header: 'Nueva categoría',
      inputs: [{ name: 'name', type: 'text', placeholder: 'Nombre (ej: Suscripciones)' }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Crear',
          handler: (data) => {
            if (!data.name?.trim()) return false;
            this.categoriesService.create({ name: data.name.trim(), type: currentType, color: '#6366f1', icon: 'receipt' })
              .subscribe({ next: (cat) => { this.categories = [...this.categories, cat]; this.form.patchValue({ categoryId: cat._id }); this.showToast('Categoría creada'); } });
            return true;
          },
        },
      ],
    });
    await alert.present();
  }

  openAdd()  { this.editingId = null; this.buildForm(); this.showModal = true; }

  openEdit(r: Recurring) {
    this.editingId = r._id;
    this.form.patchValue({
      name:       r.name,
      amount:     r.amount,
      categoryId: (r.categoryId as any)?._id || r.categoryId,
      mode:       r.mode,
      dayOfMonth: r.dayOfMonth,
      type:       r.type || 'expense',
      isActive:   r.isActive ?? true,
      notes:      r.notes || '',
    });
    this.showModal = true;
  }

  closeModal() { this.showModal = false; }

  async onSave() {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const loading = await this.loadingCtrl.create({ message: 'Guardando...' });
    await loading.present();
    const req = this.editingId
      ? this.recurringService.update(this.editingId, this.form.value)
      : this.recurringService.create(this.form.value);
    req.subscribe({
      next: async () => { await loading.dismiss(); this.showModal = false; this.loadData(); this.showToast('Recurrente guardado'); },
      error: async () => { await loading.dismiss(); this.showToast('Error al guardar', 'danger'); },
    });
  }

  async onDelete(r: Recurring) {
    const alert = await this.alertCtrl.create({
      header: 'Eliminar recurrente',
      message: `¿Eliminar "${r.name}"?`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Eliminar', role: 'destructive',
          handler: () => {
            this.recurringService.delete(r._id).subscribe({
              next: () => { this.loadData(); this.showToast('Eliminado'); },
              error: () => this.showToast('Error', 'danger'),
            });
          },
        },
      ],
    });
    await alert.present();
  }

  async activatePending(r: Recurring) {
    if (r.mode === 'template') {
      const alert = await this.alertCtrl.create({
        header: 'Confirmar monto',
        message: `Monto base: ${r.amount}. ¿Cuánto pagar este mes?`,
        inputs: [{ name: 'amount', type: 'number', value: r.amount, placeholder: 'Monto' }],
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          {
            text: 'Confirmar',
            handler: (data) => {
              this.recurringService.activate(r._id, parseFloat(data['amount'])).subscribe({
                next: () => { this.loadData(); this.showToast('Gasto generado'); },
                error: () => this.showToast('Error', 'danger'),
              });
            },
          },
        ],
      });
      await alert.present();
    } else {
      this.recurringService.activate(r._id).subscribe({
        next: () => { this.loadData(); this.showToast('Gasto generado'); },
        error: () => this.showToast('Error al activar', 'danger'),
      });
    }
  }

  getModeIcon(mode: string)  { return this.modes.find(m => m.value === mode)?.icon  || 'repeat-outline'; }
  getModeLabel(mode: string) { return this.modes.find(m => m.value === mode)?.label || mode; }

  getCategoryName(categoryId: any): string {
    if (typeof categoryId === 'object') return categoryId?.name || '';
    return this.categories.find(c => c._id === categoryId)?.name || '';
  }

  billCatName(b: BillItem):  string { return typeof b.categoryId === 'object' ? (b.categoryId as any).name  : ''; }
  billCatColor(b: BillItem): string { return typeof b.categoryId === 'object' ? (b.categoryId as any).color : '#6366f1'; }

  toggleBill(bill: BillItem): void {
    this.billItemsService.toggle(bill._id).subscribe(() => {
      this.billItemsService.getByMonth(this.currentYear, this.currentMonth)
        .subscribe(bills => { this.recurringBills = bills.filter(b => b.isRecurring); });
    });
  }

  private async showToast(message: string, color = 'success') {
    const toast = await this.toastCtrl.create({ message, duration: 2000, color, position: 'bottom' });
    await toast.present();
  }
}

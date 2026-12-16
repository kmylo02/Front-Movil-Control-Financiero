import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { IonicModule } from '@ionic/angular';
import { environment } from '../../../environments/environment';
import { Category } from '../../core/models';
import { IconComponent } from '../../shared/ui/icon.component';
import { CategoriasPage } from './categorias.page';

const url = `${environment.apiUrl}/categories`;
const cat = (name: string, over: Partial<Category> = {}): Category => ({
  _id: name,
  name,
  type: 'expense',
  icon: 'x',
  color: '#12A06A',
  isDefault: false,
  isActive: true,
  usageCount: 0,
  ...over,
});

describe('CategoriasPage (móvil)', () => {
  let fixture: ComponentFixture<CategoriasPage>;
  let page: CategoriasPage;
  let el: HTMLElement;
  let ctrl: HttpTestingController;
  const base = [
    cat('Salud', { isDefault: true, usageCount: 14 }),
    cat('Mascotas', { usageCount: 6 }),
    cat('Gimnasio antiguo', { isActive: false, usageCount: 9 }),
  ];

  const flushList = (list: Category[] = base) => {
    ctrl.expectOne(r => r.url === url && r.method === 'GET').flush(list);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CategoriasPage],
      imports: [IonicModule.forRoot(), IconComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(CategoriasPage);
    page = fixture.componentInstance;
    el = fixture.nativeElement;
    ctrl = TestBed.inject(HttpTestingController);
    page.load();
    flushList();
  });

  afterEach(() => ctrl.verify());

  const names = () => Array.from(el.querySelectorAll('.row__name')).map(n => n.textContent!.trim());

  it('lista las activas y cambia a Inactivas con sus contadores', () => {
    expect(names()).toEqual(['Mascotas', 'Salud']);
    expect(el.textContent).toContain('6 movimientos');
    expect(el.textContent).toContain('Base');
    el.querySelectorAll<HTMLElement>('[role="tab"]')[1].click();
    fixture.detectChanges();
    expect(names()).toEqual(['Gimnasio antiguo']);
    expect(el.querySelectorAll('[role="tab"]')[1].textContent).toContain('1');
  });

  it('las categorías base no se pueden editar', () => {
    page.openActions(base[0]);
    page.editSelected();
    expect(page.sheet).toBe('actions');
    page.openActions(base[1]);
    page.editSelected();
    expect(page.sheet).toBe('form');
    expect(page.fName).toBe('Mascotas');
  });

  it('inactivar: primero pide confirmación y luego hace PATCH /status', () => {
    page.openActions(base[1]);
    page.askInactivate();
    expect(page.sheet).toBe('confirm');
    ctrl.expectNone(`${url}/Mascotas/status`);
    page.confirmInactivate();
    const req = ctrl.expectOne(`${url}/Mascotas/status`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ isActive: false });
    req.flush(cat('Mascotas', { isActive: false }));
    expect(page.sheet).toBeNull();
    expect(page.ok).toContain('inactivada');
    flushList();
  });

  it('reactivar no pide confirmación', () => {
    page.openActions(base[2]);
    page.reactivateSelected();
    const req = ctrl.expectOne(`${url}/Gimnasio antiguo/status`);
    expect(req.request.body).toEqual({ isActive: true });
    req.flush(cat('Gimnasio antiguo'));
    flushList();
  });

  it('crear: valida nombre vacío y repetido (incluye inactivas) y no envía', () => {
    page.openNew();
    page.save(new Event('submit'));
    expect(page.nameError).toBe('Escribe un nombre.');
    page.fName = 'GIMNASIO antiguo';
    page.save(new Event('submit'));
    expect(page.nameError).toContain('Ya existe una categoría');
    ctrl.expectNone(r => r.method === 'POST');
  });

  it('crear: envía nombre limpio, tipo y color', () => {
    page.openNew();
    page.fName = '  Viajes ';
    page.fColor = '#2563EB';
    page.pickType('both');
    page.save(new Event('submit'));
    const req = ctrl.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ name: 'Viajes', type: 'both', color: '#2563EB' });
    req.flush(cat('Viajes'));
    expect(page.sheet).toBeNull();
    flushList();
  });

  it('con movimientos el tipo queda bloqueado al editar', () => {
    page.openActions(base[1]);
    page.editSelected();
    expect(page.typeLocked).toBeTrue();
    page.pickType('income');
    expect(page.fType).toBe('expense');
  });

  it('un 409 del servidor se muestra en el formulario', () => {
    page.openNew();
    page.fName = 'Otra';
    page.save(new Event('submit'));
    ctrl
      .expectOne(r => r.method === 'POST')
      .flush({ message: 'Ya tienes una categoría con ese nombre.' }, { status: 409, statusText: 'Conflict' });
    expect(page.serverError).toContain('Ya tienes una categoría');
    expect(page.sheet).toBe('form');
  });

  it('un error al inactivar se muestra como alerta, no como éxito', () => {
    page.openActions(base[1]);
    page.confirmInactivate();
    ctrl.expectOne(`${url}/Mascotas/status`).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(page.ok).toBe('');
    expect(el.querySelector('[role="alert"].ok--error')).not.toBeNull();
  });

  it('reintentar tras un fallo vuelve a mostrar "Cargando"', () => {
    page.categories = [];
    page.load();
    ctrl.expectOne(r => r.url === url).flush({}, { status: 500, statusText: 'Error' });
    page.load();
    expect(page.loading).toBeTrue();
    ctrl.expectOne(r => r.url === url).flush(base);
  });

  it('si falla la carga, ofrece reintentar', () => {
    page.load();
    ctrl.expectOne(r => r.url === url).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(el.textContent).toContain('No pudimos cargar las categorías');
  });
});

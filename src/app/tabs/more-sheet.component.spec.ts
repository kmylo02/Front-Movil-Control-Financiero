import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ModalController } from '@ionic/angular';

import { LOGOUT_ROLE, MoreSheetComponent } from './more-sheet.component';

describe('MoreSheetComponent', () => {
  let fixture: ComponentFixture<MoreSheetComponent>;
  let modal: jasmine.SpyObj<ModalController>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    modal = jasmine.createSpyObj<ModalController>('ModalController', ['dismiss']);
    modal.dismiss.and.resolveTo(true);
    await TestBed.configureTestingModule({
      imports: [MoreSheetComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ModalController, useValue: modal }],
    }).compileComponents();
    fixture = TestBed.createComponent(MoreSheetComponent);
    Object.assign(fixture.componentInstance, {
      user: { id: '1', name: 'Camilo Prieto', email: 'c@x.co', currency: 'COP' },
      currentPath: '/tabs/reportes',
      links: [
        { path: '/tabs/ingresos', label: 'Ingresos', icon: 'arrow-down-left' },
        { path: '/tabs/reportes', label: 'Reportes', icon: 'bar-chart' },
      ],
    });
    document.body.appendChild(el());
    fixture.detectChanges();
  });

  afterEach(() => el().remove());

  it('muestra iniciales y marca la sección actual con aria-current', () => {
    expect(el().querySelector('.avatar')!.textContent!.trim()).toBe('CP');
    const current = el().querySelector('[aria-current="page"]');
    expect(current?.textContent).toContain('Reportes');
  });

  it('tocar una sección cierra la hoja indicando a dónde navegar', () => {
    (el().querySelector('.link') as HTMLButtonElement).click();
    expect(modal.dismiss).toHaveBeenCalledWith('/tabs/ingresos', 'navigate');
  });

  it('cerrar sesión pide confirmación con el foco en "Cancelar"', async () => {
    (el().querySelector('.logout') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el().querySelector('[role="alertdialog"] h2')!.textContent).toContain('¿Cerrar sesión?');
    expect(document.activeElement?.textContent?.trim()).toBe('Cancelar');
    expect(modal.dismiss).not.toHaveBeenCalled();
  });

  it('Cancelar vuelve al menú y devuelve el foco a "Cerrar sesión"', async () => {
    (el().querySelector('.logout') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    (el().querySelector('.confirm__cancel') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el().querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement?.classList).toContain('logout');
  });

  it('confirmar cierra la hoja con el rol de logout', async () => {
    (el().querySelector('.logout') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el().querySelector('.confirm__btn') as HTMLElement).click();
    expect(modal.dismiss).toHaveBeenCalledWith(null, LOGOUT_ROLE);
  });
});

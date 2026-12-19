import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular';

import { TabsPage } from './tabs.page';
import { LOGOUT_ROLE } from './more-sheet.component';
import { AuthService } from '../core/services/auth.service';

describe('TabsPage (MobileNav)', () => {
  let component: TabsPage;
  let fixture: ComponentFixture<TabsPage>;
  let modals: jasmine.SpyObj<ModalController>;
  let auth: jasmine.SpyObj<AuthService>;

  function sheetClosingWith(role: string, data?: string) {
    return {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({ role, data }),
    };
  }

  beforeEach(async () => {
    modals = jasmine.createSpyObj<ModalController>('ModalController', ['create']);
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['logout'], { currentUser: null });
    await TestBed.configureTestingModule({
      declarations: [TabsPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ModalController, useValue: modals },
        { provide: AuthService, useValue: auth },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(TabsPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const open = () => (component as unknown as { openMore(): Promise<void> }).openMore();

  it('el botón central "+" tiene nombre accesible', () => {
    const add = fixture.nativeElement.querySelector('.bar__tab--add');
    expect(add.getAttribute('aria-label')).toBe('Agregar pago');
  });

  it('el "+" lleva a la agenda con el formulario de pago nuevo', () => {
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    (component as unknown as { addPayment(): void }).addPayment();
    expect(navigate).toHaveBeenCalledWith(['/tabs/agenda'], { queryParams: { nuevo: 1 } });
  });

  it('"Más" abre una hoja inferior de altura automática', async () => {
    modals.create.and.resolveTo(sheetClosingWith('backdrop') as never);
    await open();
    const opts = modals.create.calls.mostRecent().args[0]!;
    expect(opts.cssClass).toBe('cf-sheet');
    expect(opts.breakpoints).toEqual([0, 1]);
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('confirmar en la hoja cierra la sesión', async () => {
    modals.create.and.resolveTo(sheetClosingWith(LOGOUT_ROLE) as never);
    await open();
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });
});

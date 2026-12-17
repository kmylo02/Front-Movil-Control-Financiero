import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Notification, NotificationPrefs } from '../../core/models';
import { NotificationsService } from '../../core/services/notifications.service';
import {
  DUE_DAYS_OPTIONS,
  NotifGroup,
  PREF_ROWS,
  PrefToggleKey,
  dueDaysLabel,
  groupNotifications,
  notifAction,
  notifInfo,
  notifTime,
  notifTypeLabel,
  unreadText,
  withRead,
} from '../../core/utils/notifications';

type Filter = 'all' | 'unread';

/**
 * Notificaciones (§3): Todas / Sin leer agrupadas en Hoy, Esta semana y Antes, con su acción y
 * "Marcar como leída", más las preferencias de avisos. Mismo contenido que en escritorio.
 */
@Component({
  selector: 'app-notificaciones',
  templateUrl: './notificaciones.page.html',
  styleUrls: ['./notificaciones.page.scss'],
  standalone: false,
})
export class NotificacionesPage implements OnInit {
  @ViewChild('heading') heading?: ElementRef<HTMLElement>;

  list: Notification[] = [];
  loading = true;
  loadFailed = false;
  filter: Filter = 'all';
  busyAll = false;
  busyIds = new Set<string>();
  errorMsg = '';

  prefs: NotificationPrefs | null = null;
  prefsFailed = false;
  prefBusy = false;
  readonly prefRows = PREF_ROWS;
  readonly dueOptions = DUE_DAYS_OPTIONS.map(d => ({ value: d, label: dueDaysLabel(d) }));

  readonly info = notifInfo;
  readonly typeLabel = notifTypeLabel;

  constructor(
    private readonly api: NotificationsService,
    private readonly title: Title,
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Notificaciones · Control Financiero');
  }

  ionViewWillEnter(): void {
    this.load(this.list.length > 0);
    this.loadPrefs();
  }

  get unreadTotal(): number {
    // Del servidor: con más avisos que los cargados, la lista sola daría un número menor.
    return this.api.unreadCount$.value;
  }
  get lead(): string {
    return unreadText(this.unreadTotal);
  }
  get visible(): Notification[] {
    return this.filter === 'unread' ? this.list.filter(n => !n.read) : this.list;
  }
  get groups(): NotifGroup[] {
    return groupNotifications(this.visible);
  }

  time(n: Notification): string {
    return notifTime(n.createdAt);
  }
  action(n: Notification) {
    return notifAction(n.link, 'mobile');
  }
  trackGroup = (_: number, g: NotifGroup) => g.key;
  trackId = (_: number, n: Notification) => n._id;

  load(silent = false): void {
    if (!silent) this.loading = true;
    this.loadFailed = false;
    this.api.getAll().subscribe({
      next: list => {
        this.list = list;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        if (silent) this.errorMsg = 'No pudimos actualizar tus notificaciones.';
        else this.loadFailed = true;
      },
    });
    this.api.getUnreadCount().subscribe({ error: () => undefined });
  }

  refresh(event: Event): void {
    this.load(true);
    this.loadPrefs();
    setTimeout(() => (event as CustomEvent).detail.complete(), 400);
  }

  setFilter(filter: Filter): void {
    this.filter = filter;
  }

  markRead(n: Notification, keepFocus = true): void {
    if (n.read || this.busyIds.has(n._id)) return;
    this.busyIds.add(n._id);
    this.errorMsg = '';
    this.api.markRead(n._id).subscribe({
      next: () => {
        this.busyIds.delete(n._id);
        this.list = withRead(this.list, n._id, new Date().toISOString());
        if (keepFocus) setTimeout(() => this.heading?.nativeElement.focus());
      },
      error: () => {
        this.busyIds.delete(n._id);
        if (keepFocus) this.errorMsg = 'No pudimos marcarla como leída. Intenta de nuevo.';
      },
    });
  }

  markAll(): void {
    if (this.busyAll || this.unreadTotal === 0) return;
    this.busyAll = true;
    this.errorMsg = '';
    this.api.markAllRead().subscribe({
      next: () => {
        this.busyAll = false;
        const at = new Date().toISOString();
        this.list = this.list.map(n => (n.read ? n : { ...n, read: true, readAt: at }));
        setTimeout(() => this.heading?.nativeElement.focus());
      },
      error: () => {
        this.busyAll = false;
        this.errorMsg = 'No pudimos marcar todo como leído. Intenta de nuevo.';
      },
    });
  }

  // ── Preferencias ────────────────────────────────────────────────────
  loadPrefs(): void {
    this.prefsFailed = false;
    this.api.getPreferences().subscribe({
      next: p => (this.prefs = p),
      error: () => (this.prefsFailed = !this.prefs),
    });
  }

  setPref(key: PrefToggleKey, value: boolean): void {
    this.savePref({ [key]: value });
  }

  setDueDays(days: number): void {
    if (this.prefs?.dueDaysBefore === days) return;
    this.savePref({ dueDaysBefore: days });
  }

  private savePref(changes: Partial<NotificationPrefs>): void {
    if (this.prefBusy) return;
    this.prefBusy = true;
    this.errorMsg = '';
    this.api.updatePreferences(changes).subscribe({
      next: p => {
        this.prefs = p;
        this.prefBusy = false;
      },
      error: () => {
        this.prefBusy = false;
        this.errorMsg = 'No pudimos guardar la preferencia. Intenta de nuevo.';
      },
    });
  }

  dismissNotice(): void {
    this.errorMsg = '';
  }
}

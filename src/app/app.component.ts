import { Component, inject } from '@angular/core';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent {
  // Se crea al arrancar para aplicar el tema y seguir los cambios de "Sistema".
  private readonly theme = inject(ThemeService);
}

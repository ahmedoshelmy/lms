import { Component, inject, computed, ChangeDetectionStrategy } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { Role, ROLE_LABELS } from '../../core/interfaces/Role';
import { PushToggleComponent } from '../../shared/components/push-toggle/push-toggle.component';
import { initials } from '../../core/utils/initials.utils';
import { ChangePasswordComponent } from './change-password.component';

/**
 * The signed-in account. Name and email are changed by an administrator;
 * the password is changed here, against the server (B-4). The form that used
 * to sit here reported success without ever reaching the server.
 */
@Component({
  selector: 'app-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [PushToggleComponent, ChangePasswordComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private auth = inject(AuthService);

  user = this.auth.currentUser;

  readonly roleName = computed(() => {
    const r = this.user()?.role;
    return r ? ROLE_LABELS[r] : 'User';
  });

  readonly initials = computed(() => initials(this.user()?.name ?? 'User'));

  roleBadgeClass(): string {
    const r = this.user()?.role;
    if (r === Role.Admin) return 'badge-admin';
    if (r === Role.Instructor) return 'badge-instructor';
    return 'badge-student';
  }
}

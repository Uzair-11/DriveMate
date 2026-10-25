import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  public authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  email = signal<string>('');
  password = signal<string>('');
  showPassword = signal<boolean>(false);
  rememberMe = signal<boolean>(true);
  isLoading = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  getUserInitials(): string {
    const u = this.authService.currentUser();
    if (!u) return 'DM';
    const first = u.first_name?.charAt(0) || '';
    const last = u.last_name?.charAt(0) || '';
    return (first + last).toUpperCase() || 'DM';
  }

  handleLogoutAndStay(): void {
    this.authService.logout();
    this.successMessage.set('Signed out successfully. You can now login with another account.');
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  handleLogin(e: Event): void {
    e.preventDefault();
    if (!this.email() || !this.password()) {
      this.errorMessage.set('Please enter both email and password.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.login({ email: this.email().trim(), password: this.password() }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.success) {
          const user = res.user || this.authService.currentUser();
          this.successMessage.set('Logged in successfully! Redirecting...');
          const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
          setTimeout(() => {
            if (returnUrl) {
              this.router.navigateByUrl(returnUrl);
            } else if (user?.role === 'owner' || user?.role === 'admin') {
              this.router.navigate(['/owner']);
            } else if (user?.role === 'staff') {
              this.router.navigate(['/staff']);
            } else {
              this.router.navigate(['/']);
            }
          }, 600);
        } else {
          this.errorMessage.set(res.message || 'Invalid login credentials.');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.message || 'Login failed. Please check your credentials.');
      }
    });
  }
}

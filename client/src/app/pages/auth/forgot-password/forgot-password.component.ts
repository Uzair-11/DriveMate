import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './forgot-password.component.html',
  styleUrl: './forgot-password.component.css'
})
export class ForgotPasswordComponent {
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // Step 1: Request code
  email = signal<string>('');
  step = signal<'request' | 'reset'>('request');

  // Step 2: Reset password
  resetToken = signal<string>('');
  newPassword = signal<string>('');
  confirmPassword = signal<string>('');
  showPassword = signal<boolean>(false);

  isLoading = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  constructor() {
    this.route.queryParams.subscribe(params => {
      if (params['token']) {
        this.resetToken.set(params['token']);
        this.step.set('reset');
      }
      if (params['email']) {
        this.email.set(params['email']);
      }
    });
  }

  handleForgotPassword(e: Event): void {
    e.preventDefault();
    if (!this.email()) {
      this.errorMessage.set('Please enter your registered email address.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.forgotPassword(this.email()).subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        this.successMessage.set(res.message || 'Password reset instructions dispatched to your email.');
        this.step.set('reset');
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.message || 'Failed to dispatch reset instructions.');
      }
    });
  }

  handleResetPassword(e: Event): void {
    e.preventDefault();
    const token = this.resetToken().trim();
    const newPass = this.newPassword();

    if (!token) {
      this.errorMessage.set('Please enter the 6-digit reset code received via email.');
      return;
    }
    if (!newPass) {
      this.errorMessage.set('Please enter a new password.');
      return;
    }

    if (newPass.length < 6) {
      this.errorMessage.set('New password must be at least 6 characters long.');
      return;
    }

    if (newPass !== this.confirmPassword()) {
      this.errorMessage.set('Passwords do not match. Please re-enter.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.resetPassword(token, newPass).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.success) {
          this.successMessage.set('Password reset successfully! Redirecting to login...');
          setTimeout(() => {
            this.router.navigate(['/login']);
          }, 1500);
        } else {
          this.errorMessage.set(res.message || 'Password reset failed.');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.message || 'Invalid or expired reset code / token.');
      }
    });
  }

  togglePassword(): void {
    this.showPassword.update(v => !v);
  }
}

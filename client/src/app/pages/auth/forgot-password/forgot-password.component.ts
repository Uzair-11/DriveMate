import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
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
export class ForgotPasswordComponent implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // 3-step wizard: 'request' (enter email) -> 'verify' (6-digit OTP) -> 'reset' (new password)
  step = signal<'request' | 'verify' | 'reset'>('request');

  // Step 1: Request code
  email = signal<string>('');

  // Step 2: Verify code
  digits = signal<string[]>(['', '', '', '', '', '']);
  resendCountdown = signal<number>(60);
  canResend = signal<boolean>(false);
  private timerInterval: any = null;

  // Step 3: Reset password
  verifiedToken = signal<string>('');
  newPassword = signal<string>('');
  confirmPassword = signal<string>('');
  showPassword = signal<boolean>(false);

  isLoading = signal<boolean>(false);
  isVerifyingCode = signal<boolean>(false);
  isResending = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      if (params['email']) {
        this.email.set(params['email']);
      }

      // If user came via direct link with token query param
      if (params['token']) {
        this.validateDirectToken(params['token'], params['email']);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
  }

  validateDirectToken(token: string, email?: string): void {
    const cleanToken = token.trim();
    if (!cleanToken) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.verifyResetCode(cleanToken, email).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.success) {
          this.verifiedToken.set(cleanToken);
          this.step.set('reset');
          this.successMessage.set('Reset link confirmed! Please enter your new password.');
        } else {
          this.errorMessage.set(res.message || 'The password reset link is invalid or has expired.');
          this.step.set('request');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err.error?.message ||
          'The password reset link is invalid or has expired. Please enter your email to receive a fresh verification code.'
        );
        this.step.set('request');
      }
    });
  }

  handleForgotPassword(e: Event): void {
    e.preventDefault();
    const cleanEmail = this.email().trim();
    if (!cleanEmail) {
      this.errorMessage.set('Please enter your registered email address.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    this.authService.forgotPassword(cleanEmail).subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        this.successMessage.set(res.message || '6-digit verification code dispatched to your email.');
        if (res.dev_code && typeof res.dev_code === 'string' && res.dev_code.length === 6) {
          this.digits.set(res.dev_code.split(''));
        }
        this.step.set('verify');
        this.startResendTimer();
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.message || 'Failed to dispatch reset instructions.');
      }
    });
  }

  startResendTimer(): void {
    this.resendCountdown.set(60);
    this.canResend.set(false);
    if (this.timerInterval) clearInterval(this.timerInterval);

    this.timerInterval = setInterval(() => {
      const current = this.resendCountdown();
      if (current > 1) {
        this.resendCountdown.set(current - 1);
      } else {
        this.resendCountdown.set(0);
        this.canResend.set(true);
        clearInterval(this.timerInterval);
      }
    }, 1000);
  }

  onDigitInput(event: any, index: number): void {
    const input = event.target as HTMLInputElement;
    const val = input.value.replace(/\D/g, '');

    const currentDigits = [...this.digits()];
    currentDigits[index] = val.slice(-1);
    this.digits.set(currentDigits);

    if (val && index < 5) {
      const nextInput = document.getElementById(`reset-otp-digit-${index + 1}`) as HTMLInputElement;
      if (nextInput) nextInput.focus();
    }

    const fullCode = currentDigits.join('');
    if (fullCode.length === 6 && !currentDigits.includes('')) {
      this.handleVerifyResetCode(fullCode);
    }
  }

  onDigitKeyDown(event: KeyboardEvent, index: number): void {
    if (event.key === 'Backspace' && !this.digits()[index] && index > 0) {
      const prevInput = document.getElementById(`reset-otp-digit-${index - 1}`) as HTMLInputElement;
      if (prevInput) prevInput.focus();
    }
  }

  onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const pasteData = event.clipboardData?.getData('text') || '';
    const cleanDigits = pasteData.replace(/\D/g, '').slice(0, 6).split('');

    if (cleanDigits.length > 0) {
      const currentDigits = ['', '', '', '', '', ''];
      cleanDigits.forEach((d, i) => { currentDigits[i] = d; });
      this.digits.set(currentDigits);

      if (cleanDigits.length === 6) {
        this.handleVerifyResetCode(cleanDigits.join(''));
      }
    }
  }

  handleVerifyResetCode(fullCode?: string): void {
    const code = (fullCode || this.digits().join('')).trim();
    if (code.length !== 6) {
      this.errorMessage.set('Please enter all 6 digits of your reset verification code.');
      return;
    }

    this.isVerifyingCode.set(true);
    this.errorMessage.set(null);

    this.authService.verifyResetCode(code, this.email()).subscribe({
      next: (res) => {
        this.isVerifyingCode.set(false);
        if (res.success) {
          this.verifiedToken.set(code);
          this.step.set('reset');
          this.successMessage.set('Verification code confirmed! Now create your new password.');
        } else {
          this.errorMessage.set(res.message || 'Invalid or expired verification code.');
        }
      },
      error: (err) => {
        this.isVerifyingCode.set(false);
        this.errorMessage.set(err.error?.message || 'Invalid or expired verification code. Please check your email or click resend.');
      }
    });
  }

  resendResetCode(): void {
    const cleanEmail = this.email().trim();
    if (!cleanEmail) {
      this.errorMessage.set('Please provide your email address to resend the reset code.');
      return;
    }

    this.isResending.set(true);
    this.errorMessage.set(null);

    this.authService.forgotPassword(cleanEmail).subscribe({
      next: (res: any) => {
        this.isResending.set(false);
        this.successMessage.set(res.message || 'A fresh 6-digit reset code has been sent to your email.');
        if (res.dev_code && typeof res.dev_code === 'string' && res.dev_code.length === 6) {
          this.digits.set(res.dev_code.split(''));
        }
        this.startResendTimer();
      },
      error: (err) => {
        this.isResending.set(false);
        this.errorMessage.set(err.error?.message || 'Could not resend reset code. Please try again in a moment.');
      }
    });
  }

  handleResetPassword(e: Event): void {
    e.preventDefault();
    const token = this.verifiedToken().trim();
    const newPass = this.newPassword();

    if (!token) {
      this.errorMessage.set('Verification token missing. Please enter your 6-digit verification code.');
      this.step.set('verify');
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

    this.authService.resetPassword(token, newPass, this.email()).subscribe({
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

  goToRequestStep(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.step.set('request');
  }
}

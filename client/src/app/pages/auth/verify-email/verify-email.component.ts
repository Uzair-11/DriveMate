import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './verify-email.component.html',
  styleUrl: './verify-email.component.css'
})
export class VerifyEmailComponent implements OnInit, OnDestroy {
  authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  email = signal<string>('');
  token = signal<string | null>(null);

  // 6 separate digits for seamless OTP input
  digits = signal<string[]>(['', '', '', '', '', '']);

  isLoading = signal<boolean>(false);
  isVerifyingAuto = signal<boolean>(false);
  isResending = signal<boolean>(false);
  isAlreadyVerified = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  // Resend Timer Countdown
  resendCountdown = signal<number>(60);
  canResend = signal<boolean>(false);
  private timerInterval: any = null;

  ngOnInit(): void {
    if (this.authService.currentUser()?.is_email_verified) {
      this.isAlreadyVerified.set(true);
      this.email.set(this.authService.currentUser()!.email);
    }

    this.route.queryParams.subscribe(params => {
      if (params['email']) {
        this.email.set(params['email'].trim());
      } else if (this.authService.currentUser()?.email) {
        this.email.set(this.authService.currentUser()!.email);
      }

      if (params['token'] && !this.isAlreadyVerified()) {
        const cleanToken = params['token'].trim();
        this.token.set(cleanToken);
        this.autoVerifyToken(cleanToken);
      }
    });

    if (!this.isAlreadyVerified()) {
      this.startResendTimer();
    }
  }

  ngOnDestroy(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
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

  autoVerifyToken(token: string): void {
    this.isVerifyingAuto.set(true);
    this.errorMessage.set(null);

    this.authService.verifyEmail(token, undefined, this.email()).subscribe({
      next: (res: any) => {
        this.isVerifyingAuto.set(false);
        if (res.success) {
          this.isAlreadyVerified.set(true);
          this.successMessage.set(
            res.already_verified
              ? 'Your email address is already verified! Redirecting to your account...'
              : (res.message || 'Email verified successfully! Welcome to DriveMate.')
          );
          setTimeout(() => {
            if (this.authService.isLoggedIn()) {
              this.router.navigate(['/profile']);
            } else {
              this.router.navigate(['/login']);
            }
          }, 1800);
        } else {
          this.errorMessage.set(res.message || 'Verification link expired or invalid.');
        }
      },
      error: (err) => {
        this.isVerifyingAuto.set(false);
        this.errorMessage.set(
          err.error?.message ||
          'Verification link invalid or expired. Please enter the 6-digit code below or click resend.'
        );
      }
    });
  }

  onDigitInput(event: any, index: number): void {
    const input = event.target as HTMLInputElement;
    const val = input.value.replace(/\D/g, ''); // numbers only

    const currentDigits = [...this.digits()];
    currentDigits[index] = val.slice(-1); // keep last character
    this.digits.set(currentDigits);

    // Auto-advance to next input
    if (val && index < 5) {
      const nextInput = document.getElementById(`otp-digit-${index + 1}`) as HTMLInputElement;
      if (nextInput) nextInput.focus();
    }

    // Auto-submit if all 6 digits are filled
    const fullCode = currentDigits.join('');
    if (fullCode.length === 6 && !currentDigits.includes('')) {
      this.submitCode(fullCode);
    }
  }

  onDigitKeyDown(event: KeyboardEvent, index: number): void {
    if (event.key === 'Backspace' && !this.digits()[index] && index > 0) {
      const prevInput = document.getElementById(`otp-digit-${index - 1}`) as HTMLInputElement;
      if (prevInput) {
        prevInput.focus();
      }
    }
  }

  onPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const pasteData = event.clipboardData?.getData('text') || '';
    const cleanDigits = pasteData.replace(/\D/g, '').slice(0, 6).split('');

    if (cleanDigits.length > 0) {
      const currentDigits = ['', '', '', '', '', ''];
      cleanDigits.forEach((d, i) => {
        currentDigits[i] = d;
      });
      this.digits.set(currentDigits);

      if (cleanDigits.length === 6) {
        this.submitCode(cleanDigits.join(''));
      }
    }
  }

  submitCode(fullCode?: string): void {
    const code = (fullCode || this.digits().join('')).trim();
    if (code.length !== 6) {
      this.errorMessage.set('Please enter all 6 digits of your verification code.');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.verifyEmail(undefined, code, this.email()).subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        if (res.success) {
          this.isAlreadyVerified.set(true);
          this.successMessage.set(
            res.already_verified
              ? 'Your email address is already verified!'
              : (res.message || 'Email verified successfully! Welcome to DriveMate.')
          );
          setTimeout(() => {
            if (this.authService.isLoggedIn()) {
              this.router.navigate(['/profile']);
            } else {
              this.router.navigate(['/login']);
            }
          }, 1500);
        } else {
          this.errorMessage.set(res.message || 'Invalid or expired code.');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err.error?.message ||
          'Verification failed. Please check the 6-digit code or request a fresh one.'
        );
      }
    });
  }

  resendCode(): void {
    const cleanEmail = this.email().trim();
    if (!cleanEmail) {
      this.errorMessage.set('Please provide your email address to resend verification code.');
      return;
    }

    this.isResending.set(true);
    this.errorMessage.set(null);

    this.authService.resendVerification(cleanEmail).subscribe({
      next: (res: any) => {
        this.isResending.set(false);
        if (res.already_verified) {
          this.isAlreadyVerified.set(true);
          this.showSuccess('This email is already verified! You can proceed to your account.');
        } else {
          this.showSuccess('A fresh 6-digit verification code has been dispatched to your email!');
          this.startResendTimer();
          this.digits.set(['', '', '', '', '', '']);
        }
      },
      error: (err) => {
        this.isResending.set(false);
        this.errorMessage.set(err.error?.message || 'Could not resend email. Please try again in a moment.');
      }
    });
  }

  openMailbox(): void {
    window.open('https://mail.google.com', '_blank');
  }

  private showSuccess(msg: string): void {
    this.successMessage.set(msg);
    setTimeout(() => this.successMessage.set(null), 5000);
  }
}

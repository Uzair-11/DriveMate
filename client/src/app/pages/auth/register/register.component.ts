import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css'
})
export class RegisterComponent {
  private authService = inject(AuthService);
  private router = inject(Router);

  firstName = signal<string>('');
  lastName = signal<string>('');
  email = signal<string>('');
  phoneNumber = signal<string>('');
  password = signal<string>('');
  confirmPassword = signal<string>('');
  showPassword = signal<boolean>(false);

  // Optional Driving License fields
  includeLicense = signal<boolean>(true);
  licenseNumber = signal<string>('');
  licenseCategory = signal<string>('LMV + MCWG');
  issuingState = signal<string>('Maharashtra');

  agreeTerms = signal<boolean>(true);
  isLoading = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  togglePassword(): void {
    this.showPassword.update(v => !v);
  }

  toggleLicenseSection(): void {
    this.includeLicense.update(v => !v);
  }

  handleRegister(e: Event): void {
    e.preventDefault();

    if (!this.firstName() || !this.lastName() || !this.email() || !this.password()) {
      this.errorMessage.set('Please fill out all required fields.');
      return;
    }

    if (this.password().length < 8) {
      this.errorMessage.set('Password must be at least 8 characters long.');
      return;
    }

    if (this.password() !== this.confirmPassword()) {
      this.errorMessage.set('Passwords do not match. Please re-enter.');
      return;
    }

    if (!this.agreeTerms()) {
      this.errorMessage.set('You must accept the self-drive rental terms and age eligibility (21+).');
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    let formattedPhone = this.phoneNumber().trim();
    if (formattedPhone) {
      const cleaned = formattedPhone.replace(/[\s\-\(\)]/g, '');
      if (cleaned.startsWith('+91')) {
        formattedPhone = `+91 ${cleaned.slice(3)}`;
      } else if (cleaned.startsWith('91') && cleaned.length === 12) {
        formattedPhone = `+91 ${cleaned.slice(2)}`;
      } else if (cleaned.startsWith('0') && cleaned.length === 11) {
        formattedPhone = `+91 ${cleaned.slice(1)}`;
      } else if (cleaned.length === 10) {
        formattedPhone = `+91 ${cleaned}`;
      } else if (!formattedPhone.startsWith('+')) {
        formattedPhone = `+91 ${formattedPhone}`;
      }
    }

    const payload: any = {
      first_name: this.firstName(),
      last_name: this.lastName(),
      email: this.email(),
      phone_number: formattedPhone || undefined,
      password: this.password()
    };

    if (this.includeLicense() && this.licenseNumber() && this.licenseNumber().trim()) {
      const cleanDl = this.licenseNumber().replace(/[\s\-\/]/g, '').toUpperCase();
      const dlRegex = /^[A-Z]{2}[0-9]{2}[0-9]{4}[0-9]{4,7}$/;

      if (!dlRegex.test(cleanDl) || cleanDl.length < 12 || cleanDl.length > 16) {
        this.isLoading.set(false);
        this.errorMessage.set('Invalid Driving Licence format. Indian MoRTH licence must follow 15-character Parivahan format (e.g. MH1420210012345).');
        return;
      }

      payload.license_number = cleanDl;
      payload.license_category = this.licenseCategory();
      payload.issuing_state = this.issuingState();
    }

    this.authService.register(payload).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.success) {
          this.successMessage.set('Account registered! Redirecting to email verification...');
          setTimeout(() => {
            this.router.navigate(['/verify-email'], { queryParams: { email: this.email() } });
          }, 800);
        } else {
          this.errorMessage.set(res.message || 'Registration failed.');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err.error?.message || 'Server error during registration.');
      }
    });
  }
}

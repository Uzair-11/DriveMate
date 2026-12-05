import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import {
  AuthService,
  UserProfile,
  DrivingLicenseInfo,
  UserEmergencyContact,
  UserDocument,
  UserSessionInfo
} from '../../services/auth.service';
import { PackageService } from '../../services/package.service';
import { DigiLockerService, DigiLockerVerifyResponse } from '../../services/digilocker.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfileComponent implements OnInit {
  authService = inject(AuthService);
  private packageService = inject(PackageService);
  private digiLockerService = inject(DigiLockerService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // DigiLocker Gov Flow Signals
  showDigiLockerModal = signal<boolean>(false);
  digiLockerTxnId = signal<string>('');
  digiLockerStep = signal<'consent' | 'otp' | 'success'>('consent');
  digiLockerAadhaar = signal<string>('');
  digiLockerOtp = signal<string>('');
  digiLockerReceivedOtp = signal<string>('123456');
  digiLockerSmsText = signal<string>('');
  digiLockerConsent = signal<boolean>(true);
  digiLockerLoading = signal<boolean>(false);
  digiLockerSuccessData = signal<DigiLockerVerifyResponse | null>(null);
  isDigiLockerVerified = signal<boolean>(false);

  // Dynamic Driver Stats & Ribbon Signals
  activeBookingsCount = signal<number>(0);
  kmsDriven = signal<number>(0);
  securityDepositHeld = signal<number>(0);
  explorerPoints = signal<number>(100);

  // Active Tab
  activeTab = signal<'personal' | 'license' | 'kyc' | 'emergency' | 'security'>('personal');
  isLoading = signal<boolean>(true);
  isSaving = signal<boolean>(false);

  // Status Alerts
  successToast = signal<string | null>(null);
  errorToast = signal<string | null>(null);

  // Form Signals - Personal
  firstName = signal<string>('');
  lastName = signal<string>('');
  email = signal<string>('');
  phoneNumber = signal<string>('');
  dateOfBirth = signal<string>('');
  maxDobFor21 = signal<string>('');
  streetAddress = signal<string>('');
  city = signal<string>('');
  state = signal<string>('');
  postalCode = signal<string>('');
  country = signal<string>('India');

  calculatedAge = computed(() => {
    const dobStr = this.dateOfBirth();
    if (!dobStr) return null;
    const dob = new Date(dobStr);
    if (isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return age;
  });

  isUnderage = computed(() => {
    const age = this.calculatedAge();
    return age !== null && age < 21 && !!this.dateOfBirth();
  });

  // Form Signals - Driving License
  licenseNumber = signal<string>('');
  licenseCategory = signal<string>('LMV + MCWG');
  issuingState = signal<string>('Maharashtra');
  issuingCountry = signal<string>('India');
  licenseIssueDate = signal<string>('');
  licenseExpiryDate = signal<string>('');
  drivingLicenseInfo = signal<DrivingLicenseInfo | null>(null);

  isKycApproved = computed(() => {
    return this.authService.currentUser()?.kyc_status === 'verified' || this.drivingLicenseInfo()?.status === 'verified';
  });

  isKycRejected = computed(() => {
    const u = this.authService.currentUser();
    const dl = this.drivingLicenseInfo();
    return u?.kyc_status === 'rejected' || dl?.status === 'rejected';
  });

  kycRejectionReason = computed(() => {
    const u = this.authService.currentUser();
    const dl = this.drivingLicenseInfo();
    return u?.kyc_rejection_reason || dl?.rejection_reason || 'Submitted verification documents or details did not meet regulatory standards.';
  });

  isRestartingKyc = signal<boolean>(false);

  // Collections
  emergencyContacts = signal<UserEmergencyContact[]>([]);
  documents = signal<UserDocument[]>([]);
  sessions = signal<UserSessionInfo[]>([]);

  // Modals & New Entry States
  showAddContactModal = signal<boolean>(false);
  newContactName = signal<string>('');
  newContactRel = signal<string>('Parent');
  newContactPhone = signal<string>('');

  showAddDocModal = signal<boolean>(false);
  newDocType = signal<'national_id' | 'passport' | 'address_proof' | 'other'>('national_id');
  newDocNumber = signal<string>('');

  // Password Form Signals & Toggles
  currentPassword = signal<string>('');
  newPassword = signal<string>('');
  confirmNewPassword = signal<string>('');
  showCurPassword = signal<boolean>(false);
  showNewPassword = signal<boolean>(false);
  showConfPassword = signal<boolean>(false);

  toggleCurPassword(): void {
    this.showCurPassword.update(v => !v);
  }

  toggleNewPassword(): void {
    this.showNewPassword.update(v => !v);
  }

  toggleConfPassword(): void {
    this.showConfPassword.update(v => !v);
  }

  ngOnInit(): void {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 21);
    this.maxDobFor21.set(d.toISOString().split('T')[0]);

    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    this.loadProfileData();

    // Handle query params for tab navigation and restart
    this.route.queryParams.subscribe(params => {
      if (params['tab'] && ['personal', 'license', 'kyc', 'emergency', 'security'].includes(params['tab'])) {
        this.activeTab.set(params['tab']);
      }
      if (params['restart'] === '1' || params['restart'] === 'true') {
        this.activeTab.set('license');
      }
    });

    // Detect user's real geographical location and sync with active device session
    this.authService.detectRealLocation().then((loc: string) => {
      if (loc) {
        this.detectedRealLocation.set(loc);
        this.authService.updateSessionLocation(loc).subscribe({
          next: () => {
            this.sessions.update(list => list.map(s => ({ ...s, location: loc })));
          },
          error: () => {}
        });
      }
    });
  }

  loadProfileData(): void {
    this.isLoading.set(true);
    this.authService.getProfile().subscribe({
      next: (data) => {
        this.isLoading.set(false);
        if (data.user) {
          this.populateUserForm(data.user);
        }
        if (data.driving_license) {
          this.drivingLicenseInfo.set(data.driving_license);
          this.populateLicenseForm(data.driving_license);
        }
        this.emergencyContacts.set(data.emergency_contacts || []);
        this.documents.set(data.documents || []);
      },
      error: () => {
        this.isLoading.set(false);
        const cur = this.authService.currentUser();
        if (cur) {
          this.populateUserForm(cur);
        }
      }
    });

    this.authService.getSessions().subscribe({
      next: (sess) => this.sessions.set(sess || []),
      error: () => {}
    });

    this.packageService.getMyPackageBookings().subscribe({
      next: (bookings: any[]) => {
        if (!bookings || !bookings.length) {
          this.activeBookingsCount.set(0);
          this.kmsDriven.set(0);
          this.securityDepositHeld.set(0);
          this.explorerPoints.set(this.authService.currentUser()?.kyc_status === 'verified' ? 100 : 50);
          return;
        }

        const active = bookings.filter((b: any) => b.booking_status === 'confirmed');
        const completed = bookings.filter((b: any) => b.booking_status === 'completed');

        this.activeBookingsCount.set(active.length);

        const totalKms = completed.reduce((sum: number, b: any) => {
          const days = b.package?.duration_days || 4;
          return sum + (days * 185);
        }, 0);
        this.kmsDriven.set(totalKms);

        const totalDeposit = active.reduce((sum: number, b: any) => sum + (b.security_deposit_amount || 0), 0);
        this.securityDepositHeld.set(totalDeposit);

        const totalSpent = bookings
          .filter((b: any) => b.payment_status === 'paid')
          .reduce((sum: number, b: any) => sum + (b.total_package_amount || 0), 0);
        const points = Math.round(totalSpent / 100) + (this.authService.currentUser()?.kyc_status === 'verified' ? 100 : 50);
        this.explorerPoints.set(points);
      },
      error: () => {}
    });
  }

  populateUserForm(u: UserProfile): void {
    this.firstName.set(u.first_name || '');
    this.lastName.set(u.last_name || '');
    this.email.set(u.email || '');
    this.phoneNumber.set(u.phone_number || '');
    if (u.date_of_birth) {
      this.dateOfBirth.set(new Date(u.date_of_birth).toISOString().split('T')[0]);
    }
    this.streetAddress.set(u.street_address || '');
    this.city.set(u.city || '');
    this.state.set(u.state || '');
    this.postalCode.set(u.postal_code || '');
    this.country.set(u.country || 'India');
  }

  populateLicenseForm(l: DrivingLicenseInfo): void {
    this.licenseNumber.set(l.license_number || '');
    this.licenseCategory.set(l.license_category || 'LMV');
    this.issuingState.set(l.issuing_state || 'Maharashtra');
    this.issuingCountry.set(l.issuing_country || 'India');
    if (l.issue_date) {
      this.licenseIssueDate.set(new Date(l.issue_date).toISOString().split('T')[0]);
    }
    if (l.expiry_date) {
      this.licenseExpiryDate.set(new Date(l.expiry_date).toISOString().split('T')[0]);
    }
  }

  setTab(tab: 'personal' | 'license' | 'kyc' | 'emergency' | 'security'): void {
    this.activeTab.set(tab);
    this.clearToast();
  }

  restartKycProcess(): void {
    this.isRestartingKyc.set(true);
    this.authService.restartKyc().subscribe({
      next: (res) => {
        this.isRestartingKyc.set(false);
        if (res.driving_license) {
          this.drivingLicenseInfo.set(res.driving_license);
          this.populateLicenseForm(res.driving_license);
        } else if (this.drivingLicenseInfo()) {
          this.drivingLicenseInfo.update(dl => dl ? { ...dl, status: 'pending', rejection_reason: undefined } : null);
        }
        this.activeTab.set('license');
        this.showSuccess('KYC process restarted! You can now re-verify via DigiLocker or update your Driving Licence.');
      },
      error: (err) => {
        this.isRestartingKyc.set(false);
        this.showError(err.error?.message || 'Could not restart KYC process. Please try again.');
      }
    });
  }

  showSuccess(msg: string): void {
    this.successToast.set(msg);
    this.errorToast.set(null);
    setTimeout(() => this.successToast.set(null), 4000);
  }

  showError(msg: string): void {
    this.errorToast.set(msg);
    this.successToast.set(null);
    setTimeout(() => this.errorToast.set(null), 5000);
  }

  clearToast(): void {
    this.successToast.set(null);
    this.errorToast.set(null);
  }

  // 1. Save Personal & Address Details
  savePersonalDetails(e: Event): void {
    e.preventDefault();

    if (this.dateOfBirth()) {
      const age = this.calculatedAge();
      if (age !== null && age < 21) {
        this.showError(`Age Requirement Not Met: You are currently ${age} years old. Self-drive vehicle rentals across India require members to be at least 21 years of age as per statutory insurance policy.`);
        return;
      }
    }

    this.isSaving.set(true);

    const payload: Partial<UserProfile> = {
      first_name: this.firstName(),
      last_name: this.lastName(),
      phone_number: this.phoneNumber(),
      date_of_birth: this.dateOfBirth(),
      street_address: this.streetAddress(),
      city: this.city(),
      state: this.state(),
      postal_code: this.postalCode(),
      country: this.country()
    };

    this.authService.updateProfile(payload).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.showSuccess(res.message || 'Personal details updated successfully!');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err.error?.message || 'Could not update details.');
      }
    });
  }

  INDIAN_STATE_CODES: Record<string, string> = {
    'AN': 'Andaman and Nicobar Islands', 'AP': 'Andhra Pradesh', 'AR': 'Arunachal Pradesh', 'AS': 'Assam',
    'BR': 'Bihar', 'CH': 'Chandigarh', 'CG': 'Chhattisgarh', 'DN': 'Dadra and Nagar Haveli',
    'DD': 'Daman and Diu', 'DL': 'Delhi', 'GA': 'Goa', 'GJ': 'Gujarat', 'HR': 'Haryana',
    'HP': 'Himachal Pradesh', 'JK': 'Jammu and Kashmir', 'JH': 'Jharkhand', 'KA': 'Karnataka',
    'KL': 'Kerala', 'LA': 'Ladakh', 'LD': 'Lakshadweep', 'MP': 'Madhya Pradesh', 'MH': 'Maharashtra',
    'MN': 'Manipur', 'ML': 'Meghalaya', 'MZ': 'Mizoram', 'NL': 'Nagaland', 'OD': 'Odisha',
    'PB': 'Punjab', 'PY': 'Puducherry', 'RJ': 'Rajasthan', 'SK': 'Sikkim', 'TN': 'Tamil Nadu',
    'TS': 'Telangana', 'TR': 'Tripura', 'UP': 'Uttar Pradesh', 'UK': 'Uttarakhand', 'UA': 'Uttarakhand',
    'WB': 'West Bengal'
  };

  validateAndFormatDL(rawDl: string, expiry?: string): { valid: boolean; message?: string; cleaned?: string; state?: string } {
    if (!rawDl) return { valid: false, message: 'Driving Licence number is required.' };
    const clean = rawDl.replace(/[\s\-\/]/g, '').toUpperCase();
    const dlRegex = /^[A-Z]{2}[0-9]{2}[0-9]{4}[0-9]{4,7}$/;

    if (!dlRegex.test(clean) || clean.length < 12 || clean.length > 16) {
      return {
        valid: false,
        message: 'Invalid Driving Licence format. Indian MoRTH licence must follow standard Parivahan format (e.g. MH1420210012345: 2 letters State + 2 digits RTO + 4 digits Year + 7 digits Serial).'
      };
    }

    const stateCode = clean.slice(0, 2);
    const stateName = this.INDIAN_STATE_CODES[stateCode];
    if (!stateName) {
      return {
        valid: false,
        message: `Invalid State/UT code '${stateCode}' in licence number. Must begin with a valid Indian state code (e.g. MH, DL, KA, GJ, HR).`
      };
    }

    const issueYear = parseInt(clean.slice(4, 8), 10);
    const currentYear = new Date().getFullYear();
    if (issueYear < 1960 || issueYear > currentYear) {
      return {
        valid: false,
        message: `Invalid licence issue year (${issueYear}). Must be between 1960 and ${currentYear}.`
      };
    }

    if (expiry) {
      const exp = new Date(expiry);
      if (isNaN(exp.getTime()) || exp <= new Date()) {
        return {
          valid: false,
          message: 'Driving Licence has expired. Self-drive rentals require a valid, unexpired licence.'
        };
      }
    }

    return { valid: true, cleaned: clean, state: stateName };
  }

  // 2. Save Driving License
  saveDrivingLicense(e: Event): void {
    e.preventDefault();
    if (!this.licenseNumber() || !this.licenseExpiryDate()) {
      this.showError('Driving License Number and Expiry Date are required.');
      return;
    }

    const dlCheck = this.validateAndFormatDL(this.licenseNumber(), this.licenseExpiryDate());
    if (!dlCheck.valid) {
      this.showError(dlCheck.message || 'Invalid Driving Licence details.');
      return;
    }

    const detectedState = dlCheck.state || this.issuingState();
    this.issuingState.set(detectedState);
    this.licenseNumber.set(dlCheck.cleaned!);

    this.isSaving.set(true);
    const payload = {
      license_number: dlCheck.cleaned,
      license_category: this.licenseCategory(),
      issuing_state: detectedState,
      issuing_country: this.issuingCountry(),
      issue_date: this.licenseIssueDate() || null,
      expiry_date: this.licenseExpiryDate()
    };

    this.authService.updateLicense(payload).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        if (res.license) {
          this.drivingLicenseInfo.set(res.license);
        }
        this.showSuccess('Driving Licence details updated and queued for verification!');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err.error?.message || 'Failed to update Driving Licence.');
      }
    });
  }

  formatPhoneNumber(phone?: string): string {
    if (!phone) return '+91 Not Provided';
    const cleaned = phone.replace(/[\s\-\(\)]/g, '');
    if (cleaned.startsWith('+91')) {
      const num = cleaned.slice(3);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      const num = cleaned.slice(2);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.startsWith('0') && cleaned.length === 11) {
      const num = cleaned.slice(1);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.length === 10) {
      return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`.trim();
    }
    return phone.startsWith('+') ? phone : `+91 ${phone}`;
  }

  // 3. Emergency Contacts
  submitNewContact(): void {
    if (!this.newContactName() || !this.newContactPhone()) {
      this.showError('Contact name and phone number are required.');
      return;
    }

    let formattedPhone = this.newContactPhone().trim();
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

    this.isSaving.set(true);
    this.authService.addEmergencyContact({
      contact_name: this.newContactName(),
      relationship: this.newContactRel(),
      phone_number: formattedPhone
    }).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.emergencyContacts.update(list => [...list, res.contact]);
        this.showAddContactModal.set(false);
        this.newContactName.set('');
        this.newContactPhone.set('');
        this.showSuccess('Emergency contact added successfully!');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err.error?.message || 'Could not add contact.');
      }
    });
  }

  removeContact(id: string): void {
    this.authService.deleteEmergencyContact(id).subscribe({
      next: () => {
        this.emergencyContacts.update(list => list.filter(c => c.id !== id));
        this.showSuccess('Emergency contact removed.');
      },
      error: (err) => {
        this.showError(err.error?.message || 'Could not delete contact.');
      }
    });
  }

  // 4. KYC Identity Documents
  submitNewDocument(): void {
    if (!this.newDocNumber()) {
      this.showError('Please enter the document number.');
      return;
    }

    this.isSaving.set(true);
    this.authService.addDocument({
      document_type: this.newDocType(),
      document_number: this.newDocNumber()
    }).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.documents.update(docs => [...docs, res.document]);
        this.showAddDocModal.set(false);
        this.newDocNumber.set('');
        this.showSuccess('Document submitted for verification review!');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err.error?.message || 'Could not upload document.');
      }
    });
  }

  // 4b. DigiLocker Integration
  openDigiLockerModal(): void {
    this.digiLockerLoading.set(true);
    this.digiLockerService.initiate().subscribe({
      next: (res) => {
        this.digiLockerLoading.set(false);
        this.digiLockerTxnId.set(res.txn_id);
        this.digiLockerStep.set('consent');
        this.digiLockerOtp.set('');
        this.digiLockerConsent.set(true);
        if (res.otp) {
          this.digiLockerReceivedOtp.set(res.otp);
        }
        if (res.sms_preview) {
          this.digiLockerSmsText.set(res.sms_preview);
        } else {
          this.digiLockerSmsText.set(`VM-UIDAI: ${this.digiLockerReceivedOtp()} is your DigiLocker OTP for DriveMate verification. Valid for 10 mins.`);
        }
        this.showDigiLockerModal.set(true);
      },
      error: (err) => {
        this.digiLockerLoading.set(false);
        this.showError(err.error?.message || 'Failed to connect to DigiLocker gateway.');
      }
    });
  }

  closeDigiLockerModal(): void {
    this.showDigiLockerModal.set(false);
    this.digiLockerLoading.set(false);
  }

  proceedToDigiLockerOtp(): void {
    if (!this.digiLockerConsent()) {
      this.showError('Please agree to the DigiLocker DPDP Act consent to proceed.');
      return;
    }
    if (!this.digiLockerAadhaar() || this.digiLockerAadhaar().replace(/\D/g, '').length < 12) {
      this.showError('Please enter a valid 12-digit Aadhaar / Virtual ID number.');
      return;
    }
    this.digiLockerStep.set('otp');
    // Pre-populate demo OTP for frictionless user testing
    this.digiLockerOtp.set(this.digiLockerReceivedOtp());
  }

  fillDemoDigiLockerOtp(): void {
    this.digiLockerOtp.set(this.digiLockerReceivedOtp());
  }

  submitDigiLockerVerification(): void {
    if (!this.digiLockerOtp() || this.digiLockerOtp().length < 4) {
      this.showError('Please enter the 6-digit DigiLocker OTP.');
      return;
    }

    this.digiLockerLoading.set(true);
    this.digiLockerService.verifyAndPull({
      txn_id: this.digiLockerTxnId(),
      aadhaar_number: this.digiLockerAadhaar(),
      otp: this.digiLockerOtp(),
      fetch_driving_license: true
    }).subscribe({
      next: (res) => {
        this.digiLockerLoading.set(false);
        this.digiLockerSuccessData.set(res);
        this.digiLockerStep.set('success');
        this.isDigiLockerVerified.set(true);
        this.showSuccess('DigiLocker documents authenticated and verified successfully!');

        // Update active profile state
        if (this.authService.currentUser()) {
          this.authService.currentUser.update(u => u ? { ...u, kyc_status: 'verified' } : null);
        }

        // Reload fresh documents and DL from backend
        this.loadProfileData();
      },
      error: (err) => {
        this.digiLockerLoading.set(false);
        this.showError(err.error?.message || 'DigiLocker verification failed. Please try again.');
      }
    });
  }

  // 5. Change Password
  saveNewPassword(e: Event): void {
    e.preventDefault();
    if (!this.currentPassword() || !this.newPassword()) {
      this.showError('Please enter both current and new password.');
      return;
    }

    if (this.newPassword().length < 8) {
      this.showError('New password must be at least 8 characters.');
      return;
    }

    if (this.newPassword() !== this.confirmNewPassword()) {
      this.showError('New passwords do not match.');
      return;
    }

    this.isSaving.set(true);
    this.authService.changePassword(this.currentPassword(), this.newPassword()).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.currentPassword.set('');
        this.newPassword.set('');
        this.confirmNewPassword.set('');
        this.showSuccess('Password updated successfully!');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err.error?.message || 'Failed to update password.');
      }
    });
  }

  // 6. Device Sessions
  formatDeviceName(ua?: string): string {
    if (!ua) return 'Web Browser';
    let browser = 'Web Browser';
    let os = 'Desktop';

    if (ua.includes('Edg/')) browser = 'Microsoft Edge';
    else if (ua.includes('Chrome/')) browser = 'Google Chrome';
    else if (ua.includes('Safari/') && !ua.includes('Chrome')) browser = 'Apple Safari';
    else if (ua.includes('Firefox/')) browser = 'Mozilla Firefox';
    else if (ua.includes('Opera/') || ua.includes('OPR/')) browser = 'Opera';

    if (ua.includes('Windows NT 10.0') || ua.includes('Windows')) os = 'Windows PC';
    else if (ua.includes('Mac OS X') || ua.includes('Macintosh')) os = 'macOS';
    else if (ua.includes('iPhone')) os = 'iPhone';
    else if (ua.includes('iPad')) os = 'iPad';
    else if (ua.includes('Android')) os = 'Android Device';
    else if (ua.includes('Linux')) os = 'Linux';

    return `${browser} on ${os}`;
  }

  getDeviceIcon(ua?: string): string {
    if (!ua) return '💻';
    if (ua.includes('iPhone') || ua.includes('Android') || ua.includes('Mobile')) return '📱';
    if (ua.includes('iPad') || ua.includes('Tablet')) return '📲';
    return '💻';
  }

  detectedRealLocation = signal<string>('Ahmedabad, Gujarat, India');

  formatIpAddress(ip?: string): string {
    if (!ip || ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1') {
      return 'Local Device (127.0.0.1)';
    }
    return ip.replace('::ffff:', '');
  }

  getSessionLocation(s: UserSessionInfo): string {
    return s.location || this.detectedRealLocation();
  }

  revokeSession(id: string): void {
    this.authService.revokeSession(id).subscribe({
      next: (res) => {
        this.sessions.update(list => list.filter(s => s.id !== id && (s as any)._id !== id));
        this.showSuccess(res.message || 'Device session revoked successfully.');
      },
      error: (err) => {
        this.showError(err.error?.message || 'Could not revoke session.');
      }
    });
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}

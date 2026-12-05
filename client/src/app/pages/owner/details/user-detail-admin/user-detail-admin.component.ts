import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-user-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './user-detail-admin.component.html',
  styleUrl: './user-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  userId = signal<string>('');
  user = signal<any | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit Role Modal State
  isRoleModalOpen = signal<boolean>(false);
  isUpdatingRole = signal<boolean>(false);
  selectedRole = signal<string>('customer');
  selectedRoleHubId = signal<string>('');
  roleError = signal<string | null>(null);

  // Reset Password Modal State
  isResetPassModalOpen = signal<boolean>(false);
  isResettingPass = signal<boolean>(false);
  newPassword = signal<string>('');
  tempPassResult = signal<string | null>(null);

  // Delete Modal State
  isDeleteModalOpen = signal<boolean>(false);
  isDeleting = signal<boolean>(false);
  deleteError = signal<string | null>(null);

  // Hub Assignment Modal State
  isHubModalOpen = signal<boolean>(false);
  isUpdatingHub = signal<boolean>(false);
  selectedHubId = signal<string>('');
  branches = signal<any[]>([]);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No user identifier provided.');
      this.isLoading.set(false);
      return;
    }
    this.userId.set(id);
    this.loadUserData(id);
    this.loadBranches();
  }

  loadBranches(): void {
    this.ownerService.getBranches().subscribe({
      next: (b) => this.branches.set(b || []),
      error: (err) => console.error('[UserDetailAdmin] Failed to load branches:', err)
    });
  }

  loadUserData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getUserById(id).subscribe({
      next: (data) => {
        this.user.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[UserDetailAdmin] Failed to load user:', err);
        this.errorMessage.set(err.error?.message || 'User profile record could not be found.');
        this.isLoading.set(false);
      }
    });
  }

  showToast(type: 'success' | 'error', message: string): void {
    this.actionToast.set({ type, message });
    setTimeout(() => {
      this.actionToast.set(null);
    }, 4500);
  }

  isRejectModalOpen = signal<boolean>(false);
  rejectionReason = signal<string>('Blurry or unreadable Driving Licence photograph');

  updateKycStatus(newStatus: 'verified' | 'rejected' | 'pending'): void {
    const u = this.user();
    if (!u) return;

    if (newStatus === 'rejected') {
      this.isRejectModalOpen.set(true);
      return;
    }

    this.ownerService.updateCustomerKyc(u.id, newStatus).subscribe({
      next: () => {
        this.showToast('success', `KYC status updated to ${newStatus.toUpperCase()}`);
        this.loadUserData(u.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update KYC status.');
      }
    });
  }

  confirmRejectKyc(): void {
    const u = this.user();
    if (!u) return;

    this.ownerService.updateCustomerKyc(u.id, 'rejected', undefined, undefined, this.rejectionReason()).subscribe({
      next: () => {
        this.isRejectModalOpen.set(false);
        this.showToast('success', 'Customer KYC marked as REJECTED with explanation recorded.');
        this.loadUserData(u.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to reject KYC.');
      }
    });
  }

  toggleAccountStatus(): void {
    const u = this.user();
    if (!u) return;
    const targetStatus = u.account_status === 'active' ? 'suspended' : 'active';

    this.ownerService.updateUserStatus(u.id, targetStatus).subscribe({
      next: () => {
        this.showToast('success', `Account is now ${targetStatus.toUpperCase()}`);
        this.loadUserData(u.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update account status.');
      }
    });
  }

  openRoleModal(): void {
    const u = this.user();
    if (!u) return;
    this.selectedRole.set(u.role || 'customer');
    this.selectedRoleHubId.set(u.assigned_branch_id || '');
    this.roleError.set(null);
    this.isRoleModalOpen.set(true);
  }

  onRoleSelectionChange(nextRole: string): void {
    this.selectedRole.set(nextRole);
    const u = this.user();
    if (u && this.authService.currentUser()?.id === u.id && nextRole !== 'owner') {
      this.roleError.set('Executive Security Protection: You cannot demote yourself from the Owner role.');
      return;
    }
    this.roleError.set(null);
  }

  isSelfDemotionSelected(): boolean {
    const u = this.user();
    return Boolean(u && this.authService.currentUser()?.id === u.id && this.selectedRole() !== 'owner');
  }

  isRoleUnchanged(): boolean {
    const u = this.user();
    if (!u) return true;
    const roleMatches = this.selectedRole() === u.role;
    if (!roleMatches) return false;
    if (this.selectedRole() === 'staff') {
      return (this.selectedRoleHubId() || '') === (u.assigned_branch_id || '');
    }
    return true;
  }

  confirmRoleUpdate(): void {
    const u = this.user();
    if (!u) return;

    const targetRole = this.selectedRole();
    if (this.isSelfDemotionSelected()) {
      const msg = 'Executive Security Protection: You cannot demote yourself from the Owner role.';
      this.roleError.set(msg);
      this.showToast('error', msg);
      return;
    }

    const payloadBranchId = targetRole === 'staff'
      ? (this.selectedRoleHubId() || null)
      : undefined;

    this.isUpdatingRole.set(true);
    this.roleError.set(null);
    this.ownerService.updateUserRole(u.id, targetRole, payloadBranchId).subscribe({
      next: (res) => {
        this.isUpdatingRole.set(false);
        this.isRoleModalOpen.set(false);
        this.showToast('success', res?.message || `Role changed to ${targetRole.toUpperCase()}`);
        this.loadUserData(u.id);
      },
      error: (err) => {
        this.isUpdatingRole.set(false);
        const msg = err.error?.message || 'Failed to change role.';
        this.roleError.set(msg);
        this.showToast('error', msg);
      }
    });
  }

  openHubModal(): void {
    const u = this.user();
    if (!u) return;
    this.selectedHubId.set(u.assigned_branch_id || '');
    this.isHubModalOpen.set(true);
  }

  confirmHubUpdate(): void {
    const u = this.user();
    if (!u) return;

    this.isUpdatingHub.set(true);
    this.ownerService.updateUser(u.id, { assigned_branch_id: this.selectedHubId() || null }).subscribe({
      next: () => {
        this.isUpdatingHub.set(false);
        this.isHubModalOpen.set(false);
        this.showToast('success', 'Staff transit hub assignment updated successfully.');
        this.loadUserData(u.id);
      },
      error: (err) => {
        this.isUpdatingHub.set(false);
        this.showToast('error', err.error?.message || 'Failed to update hub assignment.');
      }
    });
  }

  openResetPassModal(): void {
    this.newPassword.set('');
    this.tempPassResult.set(null);
    this.isResetPassModalOpen.set(true);
  }

  confirmPasswordReset(): void {
    const u = this.user();
    if (!u) return;

    const candidate = this.newPassword().trim();
    if (candidate && candidate.length < 8) {
      this.showToast('error', 'New password must be at least 8 characters.');
      return;
    }

    this.isResettingPass.set(true);
    this.ownerService.resetUserPassword(u.id, candidate || undefined).subscribe({
      next: (res) => {
        this.isResettingPass.set(false);
        if (res.temporary_password) {
          this.tempPassResult.set(res.temporary_password);
        } else {
          this.isResetPassModalOpen.set(false);
          this.showToast('success', 'User password successfully reset!');
        }
      },
      error: (err) => {
        this.isResettingPass.set(false);
        this.showToast('error', err.error?.message || 'Failed to reset password.');
      }
    });
  }

  openDeleteModal(): void {
    this.deleteError.set(null);
    this.isDeleteModalOpen.set(true);
  }

  confirmDelete(): void {
    const u = this.user();
    if (!u) return;

    if (this.authService.currentUser()?.id === u.id) {
      this.deleteError.set('Executive Security Protection: You cannot delete your own logged-in Owner account.');
      return;
    }

    if (u.active_bookings > 0) {
      this.deleteError.set(`Safety Protection Guard: Cannot delete user account while there are ${u.active_bookings} active reservation(s) ongoing.`);
      return;
    }

    this.isDeleting.set(true);
    this.deleteError.set(null);

    this.ownerService.deleteUser(u.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.isDeleteModalOpen.set(false);
        this.router.navigate(['/owner'], { queryParams: { tab: 'customers' } });
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(err.error?.message || 'Safety Protection Guard: Could not delete user.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}

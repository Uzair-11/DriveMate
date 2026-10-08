import { Component, ElementRef, HostListener, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.css'
})
export class NavbarComponent {
  authService = inject(AuthService);
  private router = inject(Router);
  private elementRef = inject(ElementRef);

  mobileMenuOpen = signal<boolean>(false);
  profileDropdownOpen = signal<boolean>(false);
  currentUrl = signal<string>('');

  constructor() {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.currentUrl.set(event.urlAfterRedirects || event.url);
      this.mobileMenuOpen.set(false);
      this.profileDropdownOpen.set(false);
    });
  }

  toggleMobileMenu(): void {
    this.profileDropdownOpen.set(false);
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  toggleProfileDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.mobileMenuOpen.set(false);
    this.profileDropdownOpen.update(v => !v);
  }

  closeProfileDropdown(): void {
    this.profileDropdownOpen.set(false);
  }

  getUserInitials(): string {
    const user = this.authService.currentUser();
    if (!user) return 'D';
    const first = (user.first_name || '').trim();
    const last = (user.last_name || '').trim();
    if (first && last) {
      return (first[0] + last[0]).toUpperCase();
    }
    if (first) {
      return first.slice(0, 2).toUpperCase();
    }
    if (user.email) {
      return user.email.slice(0, 2).toUpperCase();
    }
    return 'DM';
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    // If click is outside this navbar component, close both menus
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.profileDropdownOpen.set(false);
      this.mobileMenuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapePress(): void {
    this.profileDropdownOpen.set(false);
    this.mobileMenuOpen.set(false);
  }

  logout(): void {
    this.authService.logout();
    this.profileDropdownOpen.set(false);
    this.closeMobileMenu();
    this.router.navigate(['/login']);
  }
}

import { Routes } from '@angular/router';
import { authGuard, staffGuard, ownerOrAdminGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent),
    title: 'DriveMate India - Rent The Drive, Own The Journey (Self-Drive Fleet)'
  },
  {
    path: 'fleet',
    loadComponent: () => import('./pages/fleet/fleet.component').then(m => m.FleetComponent),
    title: 'Self-Drive Fleet - Explore 4x4 SUVs, Bikes & Cruisers | DriveMate India'
  },
  {
    path: 'fleet/:id',
    loadComponent: () => import('./pages/vehicle-detail/vehicle-detail.component').then(m => m.VehicleDetailComponent),
    title: 'Vehicle Showroom & Booking - DriveMate India'
  },
  {
    path: 'vehicles',
    redirectTo: 'fleet'
  },
  {
    path: 'vehicles/:id',
    redirectTo: 'fleet/:id'
  },
  {
    path: 'packages',
    loadComponent: () => import('./pages/packages/packages.component').then(m => m.PackagesComponent),
    title: 'Curated Road Trips & Expeditions - DriveMate India'
  },
  {
    path: 'packages/:id',
    loadComponent: () => import('./pages/package-detail/package-detail.component').then(m => m.PackageDetailComponent),
    title: 'Expedition Details & Booking - DriveMate India'
  },
  {
    path: 'road-trips',
    redirectTo: 'packages'
  },
  {
    path: 'road-trips/:id',
    redirectTo: 'packages/:id'
  },
  {
    path: 'support',
    loadComponent: () => import('./pages/support/support.component').then(m => m.SupportComponent),
    title: '24/7 Driver Support & Roadside Emergency SOS - DriveMate India'
  },
  {
    path: 'faq',
    redirectTo: 'support'
  },
  {
    path: 'help',
    redirectTo: 'support'
  },
  {
    path: 'about',
    loadComponent: () => import('./pages/about/about.component').then(m => m.AboutComponent),
    title: 'About DriveMate - Our Story, Fleet & Leadership'
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/auth/login/login.component').then(m => m.LoginComponent),
    title: 'Sign In - DriveMate Self-Drive Rentals'
  },
  {
    path: 'register',
    loadComponent: () => import('./pages/auth/register/register.component').then(m => m.RegisterComponent),
    title: 'Create Account - DriveMate Self-Drive Rentals'
  },
  {
    path: 'verify-email',
    loadComponent: () => import('./pages/auth/verify-email/verify-email.component').then(m => m.VerifyEmailComponent),
    title: 'Verify Email - DriveMate Self-Drive Rentals'
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./pages/auth/forgot-password/forgot-password.component').then(m => m.ForgotPasswordComponent),
    title: 'Forgot Password - DriveMate'
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./pages/auth/forgot-password/forgot-password.component').then(m => m.ForgotPasswordComponent),
    title: 'Reset Password - DriveMate'
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/profile/profile.component').then(m => m.ProfileComponent),
    title: 'My Profile & Account Center - DriveMate'
  },
  {
    path: 'my-bookings',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/my-bookings/my-bookings.component').then(m => m.MyBookingsComponent),
    title: 'My Road Trips & Bookings - DriveMate India'
  },
  {
    path: 'sos/track/:id',
    loadComponent: () => import('./pages/sos-tracker/sos-tracker.component').then(m => m.SosTrackerComponent),
    title: 'Highway SOS Live Telemetry & Patrol Tracker - DriveMate'
  },
  {
    path: 'sos/:id',
    redirectTo: 'sos/track/:id'
  },
  {
    path: 'bookings',
    redirectTo: 'my-bookings'
  },
  {
    path: 'staff',
    canActivate: [staffGuard],
    loadComponent: () => import('./pages/staff/staff.component').then(m => m.StaffComponent),
    title: 'Station & Field Operations Staff Portal - DriveMate India'
  },
  {
    path: 'staff-portal',
    redirectTo: 'staff'
  },
  {
    path: 'owner',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/owner.component').then(m => m.OwnerComponent),
    title: 'Executive Owner Command Center - DriveMate India'
  },
  {
    path: 'owner-dashboard',
    redirectTo: 'owner'
  },
  {
    path: 'admin',
    redirectTo: 'owner'
  },
  {
    path: 'owner/fleet/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/vehicle-detail-admin/vehicle-detail-admin.component').then(m => m.VehicleDetailAdminComponent),
    title: 'Vehicle Fleet Dossier - DriveMate Admin'
  },
  {
    path: 'admin/fleet/:id',
    redirectTo: 'owner/fleet/:id'
  },
  {
    path: 'owner/hubs/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/hub-detail-admin/hub-detail-admin.component').then(m => m.HubDetailAdminComponent),
    title: 'Transit Yard Hub Dossier - DriveMate Admin'
  },
  {
    path: 'admin/hubs/:id',
    redirectTo: 'owner/hubs/:id'
  },
  {
    path: 'owner/branches/:id',
    redirectTo: 'owner/hubs/:id'
  },
  {
    path: 'admin/branches/:id',
    redirectTo: 'owner/hubs/:id'
  },
  {
    path: 'owner/bookings/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/booking-detail-admin/booking-detail-admin.component').then(m => m.BookingDetailAdminComponent),
    title: 'Trip Reservation Dossier - DriveMate Admin'
  },
  {
    path: 'admin/bookings/:id',
    redirectTo: 'owner/bookings/:id'
  },
  {
    path: 'owner/expeditions/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/expedition-detail-admin/expedition-detail-admin.component').then(m => m.ExpeditionDetailAdminComponent),
    title: 'Expedition Product Dossier - DriveMate Admin'
  },
  {
    path: 'admin/expeditions/:id',
    redirectTo: 'owner/expeditions/:id'
  },
  {
    path: 'owner/packages/:id',
    redirectTo: 'owner/expeditions/:id'
  },
  {
    path: 'admin/packages/:id',
    redirectTo: 'owner/expeditions/:id'
  },
  {
    path: 'owner/users/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/user-detail-admin/user-detail-admin.component').then(m => m.UserDetailAdminComponent),
    title: 'Driver KYC & Profile Dossier - DriveMate Admin'
  },
  {
    path: 'admin/users/:id',
    redirectTo: 'owner/users/:id'
  },
  {
    path: 'owner/customers/:id',
    redirectTo: 'owner/users/:id'
  },
  {
    path: 'admin/customers/:id',
    redirectTo: 'owner/users/:id'
  },
  {
    path: 'owner/sos/:id',
    canActivate: [ownerOrAdminGuard],
    loadComponent: () => import('./pages/owner/details/sos-detail-admin/sos-detail-admin.component').then(m => m.SosDetailAdminComponent),
    title: 'Highway SOS Emergency Dossier - DriveMate Admin'
  },
  {
    path: 'admin/sos/:id',
    redirectTo: 'owner/sos/:id'
  },
  {
    path: 'owner/dispatches/:id',
    redirectTo: 'owner/sos/:id'
  },
  {
    path: 'admin/dispatches/:id',
    redirectTo: 'owner/sos/:id'
  },
  {
    path: 'legal/:slug',
    loadComponent: () => import('./pages/legal/legal.component').then(m => m.LegalComponent),
    title: 'Legal Terms & Regulatory Compliance - DriveMate India'
  },
  {
    path: 'legal',
    redirectTo: 'legal/privacy'
  },
  {
    path: 'privacy',
    redirectTo: 'legal/privacy'
  },
  {
    path: 'privacy-policy',
    redirectTo: 'legal/privacy'
  },
  {
    path: 'rental-terms',
    redirectTo: 'legal/rental-terms'
  },
  {
    path: 'terms',
    redirectTo: 'legal/rental-terms'
  },
  {
    path: 'fastag-policy',
    redirectTo: 'legal/fastag-toll'
  },
  {
    path: 'zero-deposit-terms',
    redirectTo: 'legal/zero-deposit'
  },
  {
    path: '**',
    redirectTo: ''
  }
];

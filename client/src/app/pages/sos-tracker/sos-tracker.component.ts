import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { SosService, SosDispatchData } from '../../services/sos.service';

@Component({
  selector: 'app-sos-tracker',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './sos-tracker.component.html',
  styleUrl: './sos-tracker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SosTrackerComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private sosService = inject(SosService);

  dispatchId = signal<string>('');
  dispatch = signal<SosDispatchData | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);

  private pollInterval: any = null;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('Invalid or missing SOS reference code.');
      this.isLoading.set(false);
      return;
    }
    this.dispatchId.set(id);
    this.fetchData(id);

    // Auto-poll status every 12 seconds for real-time live updates
    this.pollInterval = setInterval(() => {
      this.fetchData(this.dispatchId(), false);
    }, 12000);
  }

  ngOnDestroy(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
    }
  }

  fetchData(id: string, showSpinner = true): void {
    if (showSpinner) this.isLoading.set(true);
    this.sosService.getSosTrack(id).subscribe({
      next: (res) => {
        this.dispatch.set(res.data);
        this.isLoading.set(false);
        this.errorMessage.set(null);
      },
      error: (err) => {
        if (showSpinner) {
          this.errorMessage.set(err.error?.message || 'Emergency SOS case could not be retrieved.');
          this.isLoading.set(false);
        }
      }
    });
  }

  getStepIndex(d: SosDispatchData): number {
    const s = d.case_status;
    if (d.coverage_zone === 'out_of_range') {
      if (s === 'reported') return 1;
      if (s === 'refund_pending') return 3;
      if (s === 'refund_processed' || s === 'closed') return 5;
      return 2;
    }

    if (s === 'reported') return 1;
    if (s === 'location_verified' || s === 'review_pending') return 2;
    if (s === 'vehicle_assigned' || s === 'employee_en_route') return 3;
    if (s === 'employee_arrived') return 4;
    if (s === 'handover_completed' || s === 'closed') return 5;
    return 2;
  }

  trackByIndex(index: number): number {
    return index;
  }
}

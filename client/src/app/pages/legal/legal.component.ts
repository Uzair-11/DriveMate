import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';

export type LegalTabSlug = 'privacy' | 'rental-terms' | 'fastag-toll' | 'zero-deposit';

@Component({
  selector: 'app-legal',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './legal.component.html',
  styleUrl: './legal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  activeTab = signal<LegalTabSlug>('privacy');

  tabs: Array<{ slug: LegalTabSlug; label: string; icon: string }> = [
    { slug: 'privacy', label: 'Privacy Policy', icon: '🛡️' },
    { slug: 'rental-terms', label: 'Rental Terms (AITP)', icon: '📜' },
    { slug: 'fastag-toll', label: 'FASTag & Toll Policy', icon: '🛣️' },
    { slug: 'zero-deposit', label: 'Zero Deposit Terms', icon: '✨' }
  ];

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const slug = params.get('slug') as LegalTabSlug;
      if (slug && ['privacy', 'rental-terms', 'fastag-toll', 'zero-deposit'].includes(slug)) {
        this.activeTab.set(slug);
      } else {
        this.activeTab.set('privacy');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  setTab(slug: LegalTabSlug): void {
    this.activeTab.set(slug);
    this.router.navigate(['/legal', slug]);
  }
}

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface BrandData {
  name: string;
  tagline: string;
  headline: string;
  subheadline: string;
  originStory: {
    title: string;
    paragraphs: string[];
  };
}

export interface FounderData {
  name: string;
  title: string;
  roleDescription: string;
  quote: string;
  bio: string;
  image?: string;
}

export interface CorePillar {
  id: string;
  title: string;
  description: string;
  icon: string;
  highlight?: string;
}

export interface MetricItem {
  label: string;
  value: string;
  description: string;
  icon?: string;
}

export interface AboutPageData {
  brand: BrandData;
  founder: FounderData;
  corePillars: CorePillar[];
  metrics: MetricItem[];
}

@Injectable({
  providedIn: 'root'
})
export class AboutService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/about`;

  private defaultData: AboutPageData = {
    brand: {
      name: 'DriveMate',
      tagline: 'Rent the drive, own the journey.',
      headline: "India’s Most Trusted Self-Drive Car & Bike Rental Platform.",
      subheadline: 'Say goodbye to surge pricing, hidden security deposit deductions, and paperwork queues. DriveMate puts the keys to India’s best self-drive SUVs, cars, and bikes directly in your hands.',
      originStory: {
        title: 'Transforming Vehicle Rental Across India',
        paragraphs: [
          'DriveMate was founded to solve the biggest headaches in the Indian vehicle rental market: unfair damage deductions, deceptive fuel policies, lack of vehicle cleanliness, and rigid restrictions on where you can travel.',
          'We built an honest, tech-driven self-drive ecosystem with All India Tourist Permits (AITP), FASTag-enabled fleets, transparent ₹ per-day pricing, and zero-deposit options. From the coastal Konkan highways to the high Himalayan mountain passes, DriveMate is your reliable road companion.'
        ]
      }
    },
    founder: {
      name: 'Uzer Shaikh',
      title: 'Founder & Owner',
      roleDescription: 'Automotive Enthusiast & Mobility Innovator',
      quote: 'Renting a car or bike in India should be as simple, honest, and exciting as the road trip itself. At DriveMate, we eliminated hidden charges and complicated security deposits so every explorer can focus purely on the joy of driving.',
      bio: 'An avid automotive traveler who has driven thousands of kilometers across India’s national highways and ghats, Uzer built DriveMate to deliver world-class vehicle rental standards tailored for Indian drivers.',
      image: '/images/founder_uzer_shaikh.jpg'
    },
    corePillars: [
      {
        id: 'exploration-ready',
        title: 'All-India Permit (AITP)',
        description: 'All vehicles carry commercial self-drive All-India Tourist Permits (AITP) and active FASTags for seamless interstate travel.',
        icon: 'mountain',
        highlight: 'Zero Border Hassles'
      },
      {
        id: 'transparent-pricing',
        title: '100% Transparent (₹)',
        description: 'Zero hidden fees, transparent GST invoices, and zero unexpected security deposit deductions on vehicle returns.',
        icon: 'shield-check',
        highlight: 'Zero Deposit Options'
      },
      {
        id: 'seamless-booking',
        title: 'Instant Digital Verification',
        description: 'Fast 2-minute booking with Driving Licence & Aadhaar verification, plus doorstep delivery across 15+ Indian cities.',
        icon: 'calendar-check',
        highlight: 'Keyless & Doorstep'
      },
      {
        id: 'roadside-support',
        title: '24/7 Pan-India Highway Support',
        description: 'Dedicated national highway emergency assistance, flat-tyre dispatch, and towing across all major Indian corridors.',
        icon: 'life-buoy',
        highlight: '24/7 Active'
      }
    ],
    metrics: [
      { label: 'Kilometers Driven', value: '1,00,000+', description: 'Across national highways, ghats & mountain passes', icon: 'map-pin' },
      { label: 'Happy Explorers', value: '99%', description: 'Verified customer satisfaction rate across India', icon: 'heart' },
      { label: 'Major Indian Cities', value: '15+', description: 'Hubs across Mumbai, Bengaluru, Delhi, Goa & Pune', icon: 'compass' },
      { label: 'Highway Assistance', value: '24/7', description: 'Active roadside companion anywhere in India', icon: 'shield' }
    ]
  };

  getAboutData(): Observable<AboutPageData> {
    return this.http.get<{ success: boolean; data: AboutPageData }>(this.apiUrl).pipe(
      map(response => response.data),
      catchError(() => of(this.defaultData))
    );
  }
}

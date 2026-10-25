# DriveMate 🚗💨
> **Rent the drive, own the journey.**  
> India's premier self-drive vehicle rental and curated highway expedition platform.

---

## 🌟 Overview

**DriveMate** is a full-stack self-drive car and expedition rental platform tailored for the Indian landscape. From rugged 4x4 SUVs (Mahindra Thar, Toyota Fortuner) tackling high-altitude Himalayan passes to luxury sedans and reliable transit city drives, DriveMate provides seamless booking, transparent pricing in Indian Rupees (₹), active FASTag support, DigiLocker driver KYC verification (simulated sandbox), and 24/7 highway SOS emergency assistance.

---

## 🚀 Key Features

### 🚙 Customer Experience
- **Fleet Discovery Catalog**: Search and filter vehicles across pickup transit hubs, vehicle categories (4x4, Luxury, Sedan, SUV, EV), fuel types, and transmission types in real-time.
- **Curated Expeditions & Road Trips**: Explore multi-day self-drive itineraries with day-by-day stage breakdowns, departure slots, route maps, and package inclusions/exclusions.
- **Instant Booking Engine**: Choose transit hubs, travel dates, and optional accessories (dashcam, roof rack, camping tent).
- **DigiLocker KYC Verification (Sandbox Engine)**: Simulated UIDAI Aadhaar and MoRTH driving license verification.
- **Razorpay Payments**: Secure payment gateway integration supporting UPI, Cards, Netbanking, and security deposit management.
- **24/7 Roadside SOS**: Emergency roadside breakdown patrol dispatch with GPS tracking across Indian expressways.

### 👑 Owner & Admin Command Center
- **Executive Operations Dashboard**: Real-time business intelligence metrics including gross revenue, fleet utilization, and active dispatches.
- **Fleet Control**: Manage physical inventory, vehicle metrics (odometer, fuel level), compliance documents (RC, Insurance, PUC, AITP, FASTag), and maintenance statuses.
- **Hubs & Yards Management**: Oversee physical transit yards, stationed fleet, and customer key collection counters.
- **Bookings Management**: Comprehensive reservation lifecycle control from traveler dossier verification and vehicle allocation to dispatch handovers and return check-in audits.
- **Expeditions Product Catalog**: Configure, price, and publish curated road-trip itineraries.
- **Users & KYC Control**: Manage platform roles, inspect customer KYC documents, and approve or reject driver submissions.
- **Highway SOS Dispatches**: Dispatch mechanics and track emergency recovery operations on expressways.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Angular 18 (Standalone Components, Signals, Reactive Forms, CSS Variables) |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB with Mongoose ODM |
| **Authentication** | JWT (JSON Web Tokens), Bcrypt.js |
| **Media Storage** | ImageKit.io Cloud Storage |
| **Payments** | Razorpay Gateway Integration |
| **Mailing** | Nodemailer |

---

## 📁 Project Architecture

```
DriveMate/
├── client/                     # Angular 18 Single-Page Application
│   ├── src/
│   │   ├── app/
│   │   │   ├── components/     # Reusable UI widgets & modals
│   │   │   ├── pages/          # Application views & admin command center
│   │   │   │   ├── fleet/      # Vehicle discovery catalog
│   │   │   │   ├── packages/   # Expeditions & road trips
│   │   │   │   ├── owner/      # Executive Owner Command Center
│   │   │   │   ├── support/    # Help desk & FAQ
│   │   │   │   └── my-bookings/# Customer reservations
│   │   │   └── services/       # Angular HTTP services & signal stores
│   │   └── styles.css          # Design system tokens & global styling
├── server/                     # Node.js Express REST API
│   ├── src/
│   │   ├── controllers/        # Business logic handlers
│   │   ├── models/             # Mongoose schemas
│   │   ├── routes/             # API endpoint definitions
│   │   ├── middleware/         # Auth, KYC & validation guards
│   │   └── server.js           # Server bootstrap entry point
├── docs/                       # Project specifications & design guides
└── logo/                       # Brand identity assets
```

---

## ⚙️ Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer)
- [MongoDB](https://www.mongodb.com/) (Local instance or MongoDB Atlas cluster)
- [npm](https://www.npmjs.com/)

### Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Uzair-11/DriveMate.git
   cd DriveMate
   ```

2. **Install dependencies**:
   ```bash
   npm run install:all
   ```

3. **Configure Environment Variables**:
   In `server/`, create a `.env` file based on `.env.example`:
   ```bash
   cp server/.env.example server/.env
   ```
   Fill in your MongoDB URI, Razorpay keys, ImageKit credentials, and email credentials.

4. **Run the Application**:
   ```bash
   # Run both backend server and frontend client concurrently:
   npm run dev
   ```

   - Frontend will be available at: `http://localhost:4200`
   - Backend API will be available at: `http://localhost:5000`

---

## 📄 License

ISC License. Built for Indian self-drive exploration and touring.

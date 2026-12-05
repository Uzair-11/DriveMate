# DriveMate 🚗💨

> **Rent the drive, own the journey.**
> India's premier self-drive vehicle rental and curated highway expedition platform.

---

## 🌟 Overview

**DriveMate** is a full-stack self-drive car and expedition rental platform tailored for the Indian landscape. From rugged 4×4 SUVs (Mahindra Thar, Toyota Fortuner) tackling high-altitude Himalayan passes to luxury sedans and reliable transit city drives, DriveMate provides seamless booking, transparent pricing in Indian Rupees (₹), active FASTag support, DigiLocker driver KYC verification (simulated sandbox), and 24/7 highway SOS emergency assistance.

---

## 🚀 Key Features

### 🚙 Customer Experience
- **Fleet Discovery Catalog** — Search and filter vehicles across pickup transit hubs, categories (4×4, Luxury, Sedan, SUV, EV), fuel types, and transmission types in real-time.
- **Curated Expeditions & Road Trips** — Explore multi-day self-drive itineraries with day-by-day stage breakdowns, departure slots, route maps, and package inclusions/exclusions.
- **Instant Booking Engine** — Choose transit hubs, travel dates, and optional accessories (dashcam, roof rack, camping tent).
- **DigiLocker KYC Verification (Sandbox)** — Simulated UIDAI Aadhaar and MoRTH driving license verification flow.
- **Razorpay Payments** — Secure payment gateway integration supporting UPI, Cards, Netbanking, and security deposit management.
- **24/7 Roadside SOS** — Emergency roadside breakdown patrol dispatch with GPS tracking across Indian expressways.
- **Email Verification & Forgot Password** — Full email-based account verification and password reset flow via Nodemailer.

### 👑 Owner & Admin Command Center
- **Executive Operations Dashboard** — Real-time business intelligence: gross revenue, fleet utilization, and active dispatches.
- **Fleet Control** — Manage physical inventory, vehicle metrics (odometer, fuel level), compliance documents (RC, Insurance, PUC, AITP, FASTag), and maintenance statuses.
- **Hubs & Yards Management** — Oversee physical transit yards, stationed fleet, and customer key collection counters.
- **Bookings Management** — Full reservation lifecycle: traveler dossier verification, vehicle allocation, dispatch handovers, and return check-in audits.
- **Expeditions Product Catalog** — Configure, price, and publish curated road-trip itineraries.
- **Users & KYC Control** — Manage platform roles, inspect customer KYC documents, and approve or reject driver submissions.
- **Highway SOS Dispatches** — Dispatch mechanics and track emergency recovery operations on expressways.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Angular 22 (Standalone Components, Signals, Reactive Forms, CSS Variables, Vitest) |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB with Mongoose ODM (34 Collections) |
| **Authentication** | JWT (JSON Web Tokens), Bcrypt.js |
| **Media Storage** | ImageKit.io Cloud Storage |
| **Payments** | Razorpay Gateway Integration |
| **Mailing** | Nodemailer (Email Verification, Password Reset) |
| **Testing** | Jest + Supertest (Backend), Vitest (Frontend) |

---

## 📁 Project Architecture

```
DriveMate/
├── client/                     # Angular 22 Single-Page Application
│   └── src/
│       ├── app/
│       │   ├── components/     # Reusable UI widgets & modals
│       │   ├── pages/          # Application views & admin command center
│       │   │   ├── auth/       # Login, Register, Verify Email, Forgot Password
│       │   │   ├── fleet/      # Vehicle discovery catalog
│       │   │   ├── packages/   # Expeditions & road trips
│       │   │   ├── owner/      # Executive Owner Command Center
│       │   │   ├── support/    # Help desk & FAQ
│       │   │   └── my-bookings/# Customer reservations
│       │   └── services/       # Angular HTTP services & signal stores
│       ├── environments/       # Environment config (dev / prod)
│       └── styles.css          # Design system tokens & global styling
├── server/                     # Node.js Express REST API
│   └── src/
│       ├── controllers/        # Business logic handlers
│       ├── models/             # Mongoose schemas (34 collections)
│       ├── routes/             # API endpoint definitions
│       ├── middleware/         # Auth, KYC & validation guards
│       ├── utils/              # Seed scripts, email service, test utilities
│       └── server.js           # Server bootstrap entry point
├── docs/                       # Project specifications & design guides
└── start.bat                   # One-click Windows launcher
```

---

## ⚙️ Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v18 or newer
- [MongoDB](https://www.mongodb.com/) (local instance or MongoDB Atlas cluster)
- [npm](https://www.npmjs.com/)

### Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Uzair-11/DriveMate.git
   cd DriveMate
   ```

2. **Install all dependencies** (root + client + server):
   ```bash
   npm run install:all
   ```

3. **Configure environment variables**:
   In `server/`, create a `.env` file based on `.env.example`:
   ```bash
   cp server/.env.example server/.env
   ```
   Fill in your MongoDB URI, Razorpay keys, ImageKit credentials, and email credentials.

4. **Run the application**:
   ```bash
   # Run both backend server and frontend client concurrently:
   npm run dev
   ```
   | Service | URL |
   | :--- | :--- |
   | Frontend (Angular) | http://localhost:4200 |
   | Backend (Express API) | http://localhost:5000 |

   **Windows users** can also double-click `start.bat` to launch both services.

5. **Run automated test suites**:
   ```bash
   # Backend integration tests (Jest + Supertest):
   npm --prefix server test

   # Frontend component tests (Vitest):
   npm --prefix client test

   # Production build verification:
   npm --prefix client run build

   # Clean build caches and create a source-only archive (excludes dist/, .angular/, node_modules/, .env):
   npm run package:zip
   ```

---

## 🔑 Environment Variables

Create `server/.env` based on `server/.env.example` with the following keys:

```env
# Server & CORS
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:4200

# MongoDB
MONGODB_URI=mongodb://127.0.0.1:27017/drivemate

# JWT (required in all environments)
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRES_IN=15m

# ImageKit
IMAGEKIT_PUBLIC_KEY=your_imagekit_public_key
IMAGEKIT_PRIVATE_KEY=your_imagekit_private_key
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_id

# Razorpay (required in all environments)
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

# Nodemailer (Gmail SMTP)
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_password

# Optional dev/sandbox flags (disabled by default)
ALLOW_MOCK_PAYMENTS=false
ALLOW_DIGILOCKER_SANDBOX=false
ALLOW_IN_MEMORY_FALLBACK=false
```

---

## 📄 License

ISC License. Built for Indian self-drive exploration and touring.

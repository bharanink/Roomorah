# Roomorah Complete End-to-End Product Demo Script

A complete presenter walkthrough and automated API runner covering every **Roomorah** module — from **creating an owner login** through **PG setup, staff onboarding, tenant check-in, rent invoice & PDF generation, payment receipt collection, complaints, expenses, reports, public PG marketplace, and SaaS GST billing**.

---

## Option 1 — Instant Demo Setup (Recommended Before Presenting)

1. Start the full local stack (PostgreSQL + Fastify API + React Web):
   ```powershell
   .\start-local.bat
   ```
2. Run the automated end-to-end demo population script:
   ```powershell
   pnpm demo:run
   ```
   **What `pnpm demo:run` executes automatically against your live local API:**
   - Registers a fresh PG owner account and completes Business Profile + Financial Defaults + PG Property + Operational Settings + Onboarding
   - Builds `Tower Alpha -> First Floor -> Room 101 (Double AC, 2 beds) & Room 102 (Single Suite, 1 bed)`
   - Creates Staff (`Murugan Sundaram` - Head Cook with salary structure, attendance & shift + `Priya Dharshini` - Hostel Warden) and generates monthly payroll
   - Registers active Tenants (`Karthik Rajan`, `Ananya Krishnan`), allocates beds, and completes Check-In
   - Adds a sub-meter Electricity Add-On charge, generates and issues a **Rent Invoice**, and saves the branded vector PDF to `tmp/demo-output/`
   - Collects a partial **UPI Payment**, generates the immutable **Official Payment Receipt**, and saves its branded PDF to `tmp/demo-output/`
   - Adds a utility Vendor (`TANGEDCO Chennai EB`), logs an Owner Expense, logs a Tenant Complaint, publishes the PG on the **Public Marketplace**, and submits a **Visitor Enquiry**
   - Prints ready-to-use **Login Email, Password, Direct Invoice/Receipt URLs, and Public Marketplace Link** in your terminal!

---

## Option 2 — Complete Live Click-by-Click Presenter Script (~15 Minutes)

Follow this narrative flow during a live investor, partner, or PG owner demo in Chrome (`http://localhost:5173`).

---

### Act 1: Public Site, Multilingual & Theme First Impression (`1 min`)

- **Open**: `http://localhost:5173`
- **Highlight**:
  1. Toggle **Light / Dark Mode** in the top navigation bar and refresh to show session persistence.
  2. Open the **Language Selector** and switch briefly to **Tamil (`தமிழ்`)** or **Hindi (`हिन्दी`)** (20 supported languages, including RTL Arabic/Urdu), then switch back to **English**.
- **Say**: _"Roomorah works natively in 20 languages with Light & Dark themes for non-technical PG owners and staff."_

---

### Act 2: Owner Signup & Guided Onboarding (`2 min`)

- **Open**: Click **Get Started / Register** (`http://localhost:5173/register`)
- **Fill Form**:
  - **Full Name**: `Meera Nair`
  - **Organization / PG Name**: `Skyline Grand PG`
  - **Email**: `meera.skyline@gmail.com` _(personal Gmail/Yahoo/Outlook emails work directly)_
  - **Mobile**: `9840012345`
  - **Password**: `DemoOwner@2026!` (toggle the eye icon to verify Show/Hide password)
  - Check **Accept Terms** -> Submit
- **Guided Onboarding Wizard** (`/app/onboarding`):
  - **Step 2 (Business Profile)**: Display name `Skyline Grand PG`, Chennai address.
  - **Step 3 (First PG Property)**: Property `Skyline OMR Main Block`, code `SKY01`, type `Co-ed`, Food `Available`, Wi-Fi `On`.
  - **Step 5 (Financial Defaults)**: Currency `INR`, Monthly due day `5`, Grace period `3 days`, Fixed late fee `₹250`, Security deposit `₹15,000`.
  - **Step 6**: Click **Complete Onboarding** -> redirects automatically to `/app`.

---

### Act 3: Property Structure — Buildings, Floors, Rooms & Beds (`1.5 min`)

- **Navigate**: Sidebar -> **Rooms & Beds** (`/app/rooms`)
- **Show & Click**:
  1. Open **Buildings & Floors** (`/app/rooms/structures`): add `Tower Alpha` (`TA`) and `First Floor` (`Floor 1`).
  2. Click **+ Add Room** (`/app/rooms/new`):
     - Room Number `101`, Type `Double`, Capacity `2`, Rent `₹9,500`, Security Deposit `₹15,000`, Initial Beds `2`, Amenities: `Wi-Fi`, `AC`, `Attached Bathroom`.
  3. Repeat or highlight **Room 102 (Single Suite, ₹13,500)** and **Pricing Rules** (`/app/rooms/pricing`).
- **Say**: _"Real-time occupancy and availability are always derived from actual bed rows—never manual counters—preventing double-booking."_

---

### Act 4: Staff Management, Attendance, Shifts & Payroll (`2 min`)

- **Navigate**: Sidebar -> **Staff** (`/app/staff`)
- **Show & Click**:
  1. Click **+ Add Staff Member**:
     - Name `Murugan Sundaram`, Designation `Head Cook`, Phone `9840100101`, Employment Type `Full Time`, Assign to `Skyline OMR Main Block`.
     - Expand Initial Salary: Basic `₹18,000`, Allowances `₹2,000`, Bonuses `₹500`, Deductions `₹500` (Net `₹20,000`). Submit cleanly (scroll inside viewport-bounded modal).
  2. Switch tabs inside **Staff Hub**:
     - **Attendance** (`/app/staff/attendance`): Mark `Murugan Sundaram` **Present** today (`06:30` – `14:30`).
     - **Shifts** (`/app/staff/shifts`): Create `Morning Kitchen Duty` (`06:00–14:00`) and assign it (note DB overlap guard).
     - **Leaves** (`/app/staff/leaves`): Show leave requests & approval workflow.
     - **Payroll** (`/app/staff/payroll`): Click **Generate Monthly Payroll** -> show calculated salary slip & payment ledger.

---

### Act 5: Tenant Registration, Bed Allocation & Check-In (`2 min`)

- **Navigate**: Sidebar -> **Tenants** (`/app/tenants`) -> **+ Register Tenant** (`/app/tenants/new`)
- **Fill Form**:
  - Name `Karthik Rajan`, Phone `9840055111`, Email `karthik.rajan@gmail.com`, Occupation `Software Engineer`, Emergency contact.
  - Set Tenant Status -> **Active** (verified KYC).
- **Allocate Bed**:
  - Sidebar -> **Allocations & Stays** (`/app/allocations`) -> **+ Allocate Bed** (`/app/allocations/new`):
  - Select `Skyline OMR Main Block` -> `Room 101` -> `Bed 1` -> `Karthik Rajan` -> Agreed Monthly Rent `₹9,500`, Deposit `₹15,000` -> Confirm.
  - Open Allocation -> click **Check In**, complete checklist -> bed switches to **Occupied** transactionally.

---

### Act 6: Branded Monthly Rent Invoice & Signature PDF (`2 min`)

- **Navigate**: Sidebar -> **Rent** (`/app/billing`)
- **Show & Click**:
  1. Go to **Charges & Utilities** (`/app/billing/charges`): Add `Room 101 AC Electricity Sub-meter Share` (`₹850.00`) included in next monthly invoice.
  2. Return to **Billing Overview** -> click **Generate Monthly Invoice** for `Karthik Rajan` -> check `Issue Immediately`.
  3. Open the newly created Invoice (`/app/billing/invoices/:invoiceId`):
     - **Showcase the Signature Roomorah Invoice Sheet**: Midnight-indigo header banner, deterministic `DOCUMENT SEAL: RMR-INV-...`, dual Issued By / Resident architectural cards, itemized rent + electricity rows, agreement snapshot summary, and dark `Balance Due` hero strip (`₹10,350.00`).
     - Click **Download PDF** -> open the downloaded PDF side-by-side to show matching multi-font vector branding, tables, and seal!

---

### Act 7: Payment Collection & Official Payment Receipt (`1.5 min`)

- **Navigate**: Click **Collect Payment** straight from the invoice (or Sidebar -> **Payments** -> `/app/payments/collect`)
- **Collect Partial Payment**:
  - Enter Amount `₹5,000.00`, Method **UPI**, Transaction Reference `UTR-DEMO-001` -> Submit.
- **Show Receipt**:
  - Click into the Payment (`/app/payments/:paymentId`):
  - Highlight the teal-accented **OFFICIAL RECEIPT** sheet showing 3-column balance reconciliation (`Previous Outstanding ₹10,350.00` -> `Amount Received ₹5,000.00` -> `Remaining Balance ₹5,350.00`), Refund/Reversal audit controls, and **Download Receipt PDF**.

---

### Act 8: PG Complaints & Owner Expenses (`1.5 min`)

- **Complaints** (`/app/complaints`):
  - Submit or open a complaint (`Solar hot water timer check on Floor 1`), update Priority -> **Medium**, Status -> **In Progress** -> **Resolved** (mention tenants can also **Reopen** if unsatisfied).
- **Expenses & Accounting** (`/app/expenses`):
  - Add Vendor (`TANGEDCO Chennai EB`), record `Tower Alpha Monthly EB Bill` (`₹4,200.00`), and highlight approval workflows + Profit & Loss separation from tenant utility recoveries.

---

### Act 9: Owner Dashboard, Reports & BI Analytics (`1 min`)

- **Navigate**: Sidebar -> **Overview** (`/app`) & **Reports** (`/app/reports`)
- **Highlight**:
  - All KPIs reflect live data: Occupied vs Vacant Beds, Active Tenants, Expected vs Collected Rent, Expenses, Complaints, and clickable Quick Actions (`Refresh`, `View Complaints`, `Add Staff`, `Collect Rent`).
  - Switch report tabs (`Revenue`, `Payments`, `Occupancy`, `Expenses`, `Financial`, `Tenants`, `Staff`) + CSV/PDF export.

---

### Act 10: Public PG Marketplace, Enquiries & Referrals (`1 min`)

- **Owner Marketplace Console** (`/app/marketplace`):
  - Edit listing details -> click **Publish**.
  - Open the SEO-friendly Public Listing URL (`/pg/tamil-nadu/chennai/thoraipakkam/skyline-grand-pg-executive-pg`) in an incognito tab or after signing out -> verify live available bed count updates automatically when beds are allocated!
  - Submit a Visitor Enquiry on the public page -> return to Owner **Tenant Enquiries** (`/app/marketplace/enquiries`) to show the lead arriving live.

---

### Act 11: SaaS Subscriptions & GST Tax Invoice Preview (`1 min`)

- **Navigate**: Sidebar -> **Subscription & Billing** (`/app/subscription`)
- **Highlight**:
  - Current Plan (`Free Plan`) with live PG/Bed/Staff usage meters.
  - Pricing cards (`Starter`, `Professional`, `Enterprise`), coupon discount preview, Razorpay signature-verified checkout modal, and **Billing History -> Preview** showing the Roomorah **GST TAX INVOICE (`SAC 998314`)** with CGST/SGST split and PDF download.

---

## Troubleshooting Quick Checks

- Verify API health: `pnpm deploy:verify -- --api http://127.0.0.1:4000`
- View Swagger API Docs locally: `http://localhost:4000/api/v1/docs`
- Reset & run automated demo anytime: `pnpm demo:run` (creates an isolated fresh organization per run)

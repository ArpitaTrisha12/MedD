# MedD backend

This is a standalone Express API for the existing React app. It connects to
MongoDB before accepting requests and exposes `GET /api/health` and
`GET /api/doctors`.

## Configure MongoDB Atlas

1. Create a cluster in MongoDB Atlas.
2. In **Database Access**, create a database user with a strong password and
   the minimum permissions the app needs.
3. In **Network Access**, add the IP address of the computer running this
   backend. Avoid allowing access from everywhere for a local development
   setup.
4. In the cluster's **Connect** dialog, select **Drivers** and copy the
   connection string.
5. Copy `.env.example` to `.env` in this folder. Put the copied URI in
   `MONGODB_URI` and replace its database name with `medd` if needed. URL-encode
   special characters in the username or password.
6. Keep `.env` private; it is ignored by Git. Never put the Atlas URI in the
   React frontend or commit it.
7. Set `JWT_SECRET` to a random secret of at least 32 characters. Generate one
   locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"`
   and copy the output into `.env`. Do not reuse the example value or commit
   the generated secret.

## Install and run

Use Node.js 20 or newer. From this folder, run:

```powershell
npm install
npm run migrate:doctors
npm run dev
```

The doctor migration uses stable IDs and upserts, so rerunning it does not
create duplicate records. The API listens on port `5000` by default, after
MongoDB connects. Verify the connection at `http://localhost:5000/api/health`;
doctor records are available at `http://localhost:5000/api/doctors`.
Configure `PORT` and `CLIENT_ORIGIN` in `.env` to match your local setup. The
React app defaults to `http://localhost:4000`; set `VITE_API_URL` in the
frontend environment if your API uses another origin.

## Authentication

- `POST /api/auth/register` creates Patient accounts only. Passwords are hashed
  before they are stored.
- `POST /api/auth/login` verifies email, password, and the selected role. The
  session is an HTTP-only cookie; credentials are not stored in browser
  `localStorage`.
- `GET /api/auth/me` returns the signed-in account; `POST /api/auth/logout`
  clears its session.
- Doctor and Admin accounts cannot be self-registered. To provision one from a
  trusted PowerShell session, set the account variables and enter its password
  securely. Do not put passwords in command arguments or committed files:

```powershell
$env:PROVISION_NAME = 'Account name'
$env:PROVISION_EMAIL = 'account@example.com'
$env:PROVISION_ROLE = 'Admin'
$securePassword = Read-Host 'Account password' -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:PROVISION_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  npm run auth:provision-user
} finally {
  Remove-Item Env:\PROVISION_NAME, Env:\PROVISION_EMAIL, Env:\PROVISION_ROLE, Env:\PROVISION_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}
```

## Database activity audit history

The append-only `AuditLog` model stores new activity in MongoDB's `auditlogs`
collection. Records are written for supported account, profile, appointment,
review, prescription, and health-report operations. No historical records are
backfilled. Audit entries contain fixed action labels and record/user IDs only;
they do not store passwords, tokens, profile details, diagnoses, report contents,
or other medical data.

- `GET /api/audit-logs` is Admin-only and supports `from`, `to`, `userRole`,
  `operationType`, `module`, `page`, and `limit` query parameters.
- The Admin UI is available at `/audit-history`.
- There are no audit-log update or delete API routes, and the Mongoose model
  rejects update/delete operations.
- Appointment confirmation requires a successful payment. A successful demo
  payment confirms the appointment automatically; the Doctor confirmation
  endpoint also rejects unpaid appointments.

## Payments

Payments are saved in the MongoDB `payments` collection and linked to the
authenticated patient and appointment. The amount is always read from the
server-calculated appointment fee; browser-supplied amounts are ignored.
Payment records contain a unique `DEMO-` transaction reference and payment
status metadata. The application does not collect card numbers or CVV.

- `POST /api/payments/checkout` (Patient) creates or resumes a demo checkout
  for bKash, Nagad, or Card (`cardBrand` can be `visa` or `mastercard`).
- The returned checkout URL is the MedD `/payment/demo` page. Patients choose
  a simulated success or failure there; no external payment gateway is called
  and no real money is charged.
- `POST /api/payments/:id/demo-result` (Patient) processes the selected outcome
  for that patient's own pending demo payment. Successful outcomes mark the
  payment Paid and appointment Confirmed; failed outcomes leave the appointment
  Pending. A failed payment can be retried with a new transaction reference.
- `GET /api/payments/mine` and `GET /api/payments/:id` (Patient) return only
  the signed-in patient's payment history.
- `GET /api/payments/admin` (Admin) provides payment monitoring with patient
  and appointment details. Doctor and Patient roles cannot access this route.
- A database unique index permits at most one Pending or Paid attempt per
  appointment. Initiation, simulated outcomes, and appointment confirmation
  are written to `auditlogs`.
- Configure `CLIENT_ORIGIN` to the frontend origin used by the backend, for
  example `http://localhost:5173` in local development.

The visible bKash, Nagad, and Card options are demo choices only. Existing
gateway payment records remain readable for history, but provider checkout,
status resolution, and callback routes are not active.

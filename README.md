# KN KITCHEN

A catering admin panel built with Next.js 16, TypeScript, Tailwind CSS, Motion, FastAPI and async SQLAlchemy. Prices use Pakistani rupees. Run it on a trusted machine or put both services behind access controls before deployment. Sign in with username admin. On the first startup, the API creates an administrator and writes a random password to .env.admin in the project root unless ADMIN_PASSWORD is set. Keep this file private. After signing in, change the password under Users and securely remove the initial password file. Changing the password signs you out. Use HTTPS and set COOKIE_SECURE=1 when deployed. Sessions expire after 12 hours.

## Start in PowerShell

Use Python 3.12 and Node.js 22 or newer. From the project root, copy the example once if using Neon.

```powershell
Copy-Item .env.example .env
```

Set DATABASE_URL in the root .env to your Neon PostgreSQL connection string. Use a direct endpoint and a database user with table creation privileges. The backend uses asyncpg and verified TLS. An existing environment variable takes precedence. Without a URL the API creates kitchen.db in its working directory for local development. Local data does not transfer to Neon automatically.

Start the API from the root.

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python -m uvicorn main:app --app-dir backend --reload --port 8011
```

Startup creates the tables and seeds five items once. API docs are at http://127.0.0.1:8011/docs.

In another terminal from the root run

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- -p 3011
```

Open http://localhost:3011. Next proxies /api to the local API on port 8011. Keep both processes running. For production run npm.cmd run build followed by npm.cmd start -- -p 3011 in frontend.

## Using the panel

Choose New Order or New Quotation. Use the item dropdown for catalog rates or type a manual item. Rates can be overridden on each row. The API rounds each line to paisa before summing. Orders and quotations use separate database IDs displayed as ORD-0001 and QTN-0001. Status changes are saved immediately. Outstanding excludes cancelled orders.

Click the download icon for a single A4 PDF or click the document number to preview it. Print the downloaded file at actual size. Long bills use compact spacing, two item columns and automatic scaling.

## Checks

Run backend/.venv/Scripts/python backend/smoke.py from the root for isolated in-memory SQLite API tests. Run npm.cmd run build inside frontend for compilation and type checks.


## Accounts and billing

Only the main administrator can create users, change names, reset passwords or disable access. The API saves the creator ID and a name snapshot on new documents. Older documents display Legacy record. Startup adds missing creator columns and creates the users and sessions tables. Discount and subtotal are stored in each document's JSON data. Discounts are fixed rupee amounts applied before advance payments.

Branding uses copies of public/KN-LOGO.png and public/banner.jpeg in frontend/public.

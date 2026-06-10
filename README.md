# SupplyPulse v2

Supply chain visibility with a heartbeat: lead-time prediction, a reorder advisor, supplier scorecards, demand forecasting, landed-cost analysis, and shared team workspaces.

**Stack:** Vite + React 18 + TypeScript · Tailwind CSS · Supabase (Postgres, Auth, RLS) · Vercel (hosting + serverless AI endpoint) · Anthropic Claude (cached, on-demand insights).

---

## Deploy in ~20 minutes

### 1. Supabase (database + auth)

1. Create a project at [supabase.com](https://supabase.com) (free tier is fine).
2. Open **SQL Editor** → paste the entire contents of `supabase/migration.sql` → **Run**. It creates every table, the org/role security functions, RLS policies, and the attachments bucket. It is safe to run once on a fresh project.
3. **Authentication → Providers → Email**: leave email/password enabled.
   - Optional for faster testing: **Authentication → Settings** → disable "Confirm email" so signups log in instantly. Re-enable for production.
4. **Project Settings → API**: copy the **Project URL**, the **anon public** key, and the **service_role** key (keep the last one secret).

### 2. GitHub

1. Create a new empty repo (e.g. `supplypulse`).
2. From this folder:
   ```bash
   git init && git add -A && git commit -m "SupplyPulse v2"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/supplypulse.git
   git push -u origin main
   ```

### 3. Vercel (hosting + AI endpoint)

1. At [vercel.com](https://vercel.com) → **Add New → Project** → import the repo. Framework preset: **Vite** (auto-detected). Build command `npm run build`, output `dist` (defaults).
2. **Environment Variables** (add all five):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_ANON_KEY` | anon public key |
   | `SUPABASE_URL` | same Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (server-side only) |
   | `ANTHROPIC_API_KEY` | from [console.anthropic.com](https://console.anthropic.com) |

3. **Deploy.** Vercel serves the SPA and hosts `api/insight.js` as a serverless function at `/api/insight`.
4. Back in Supabase: **Authentication → URL Configuration** → set Site URL to your Vercel URL (e.g. `https://supplypulse.vercel.app`) so email confirmation links land correctly.

### 4. First run

1. Open your Vercel URL → **Get started** → sign up → **Create organization**.
2. On the empty dashboard, click **Load sample data** to explore everything immediately, or go to **Import data** and upload your real CSV/Excel files.
3. **Settings → Invite teammates** → copy an invite link. Anyone who signs up through it lands in *your* org and sees the same data. That's the multi-user fix: data belongs to the organization, not to individual accounts.

### Local development

```bash
npm install
cp .env.example .env        # fill in the two VITE_ values
npm run dev                 # http://localhost:5173
```

Note: the `/api/insight` AI endpoint only runs on Vercel (or `vercel dev`). Everything else works locally; AI buttons will show a friendly error without it.

---

## How the AI stays cheap

- AI is **never automatic** — only the explicit "Explain with AI" buttons call it.
- Every response is **cached** in the `ai_insights` table, keyed by a hash of the exact input. Same numbers → cached answer, zero tokens.
- Model is **Claude Haiku** with a 300-token cap and 3–4 sentence prompts.
- All math (lead times, risk, forecasts, reorder logic) is computed statistically in the browser for free; AI only narrates.

## Data model (one line)

Everything hangs off `organizations`; `org_members` carries roles (`admin`/`member`); every domain table is `org_id`-scoped with RLS `org_id in (select user_org_ids())`, so teammates share one dataset securely.

## Import formats

CSV or Excel with any column names — the importer auto-maps headers and lets you correct the mapping. Required fields per type:

- **Purchase orders**: po_number, supplier, sku, quantity, order_date, requested_delivery_date, unit_cost (+ optional freight/insurance/customs/other fees, description)
- **Shipments**: po_number, sku, actual_delivery_date, quantity_received
- **Inventory**: sku, quantity_on_hand (+ optional description, reorder_point, site, location)
- **Sales**: sku, sale_date, quantity_sold

Dates accept `YYYY-MM-DD` or `MM/DD/YYYY`.

## Troubleshooting

- **"Missing VITE_SUPABASE_URL"** in console → env vars not set (locally: `.env`; Vercel: project settings, then redeploy).
- **Signup says "check your email" forever** → disable email confirmation in Supabase auth settings, or configure SMTP.
- **AI button: "Insight service unavailable"** → check the three server-side env vars in Vercel and the function logs (Vercel → Deployments → Functions).
- **Teammate sees empty data** → they created their own org instead of using your invite link. Have them sign up via the invite URL from Settings.

## Phase 2 (planned, not in this build)

QuickBooks integration · ML forecasting service (the forecast layer is a swappable interface ready for it) · file attachments UI.

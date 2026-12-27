# Incubator Hub

Track ventures through three portfolios: **Ideation Lab** (Spark, Validation), **Incubation** (Prototype, MVP Build, Pilot)
and **Ventures** (Launched, Go-to-Market, Scaling). Describe an idea in one line and the name, logo, domain and stage are
filled in automatically by simple rules (no AI service). You can change any of them.

Each venture has an **ICE score** (impact, confidence, ease), a **next step** and a stage history. The list can be searched,
sorted by score and exported to CSV; **Insights** shows totals, what to back next and what has not moved for 30 days.

## Run

    npm install
    npm start        # http://localhost:3000
    npm test

## Settings

| Variable | Purpose |
|---|---|
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | Microsoft app registration, redirect URI `<site>/auth/callback`. |
| `ALLOWED_USERS` | Comma-separated e-mails that may sign in. |
| `SESSION_SECRET` | Long random string that signs the sign-in cookie. |
| `DATABASE_URL` | Postgres. Without it entries are stored in `data/` and lost on a hosted restart. |

## On a phone

Open the site, then **Add to Home screen** (Android Chrome menu, or the Share button in iPhone Safari).

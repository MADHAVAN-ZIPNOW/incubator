# Incubator Hub

Track ventures through three portfolios: **Ideation Lab** (Spark, Validation), **Incubation** (Prototype, MVP Build, Pilot)
and **Ventures** (Launched, Go-to-Market, Scaling). Describe an idea in one line and the name, logo, domain and stage are
filled in automatically by simple rules (no AI service). You can change any of them.

## Run

    npm install
    npm start        # http://localhost:3000
    npm test

## Settings

| Variable | Purpose |
|---|---|
| `APP_PASSCODE` | Team passcode. Required on Render. |
| `DATABASE_URL` | Postgres. Without it entries are stored in `data/` and lost on a hosted restart. |

## On a phone

Open the site, then **Add to Home screen** (Android Chrome menu, or the Share button in iPhone Safari).

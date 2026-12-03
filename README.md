# SmartCommute AI — MVP 0.1
Dependency-free local-first mobile PWA. No account, API or backend. All records stay in IndexedDB. The predictor weights actual historical trips by recency, weekday and departure-time similarity; sparse data blends with a baseline. It does not claim calibrated arrival probabilities.

## Run locally
From this folder run `python -m http.server 8000`, then open `http://localhost:8000`. Run `npm test` with Node 22 for six engine tests. No dependency installation or build required.

## Deploy
Create a public GitHub repository, upload the extracted contents (including `.github`), and in Settings > Pages select GitHub Actions as source. Push to main or run the Deploy Pages workflow. Open the resulting HTTPS Pages URL on your phone. Android Chrome: menu > Install app/Add to Home screen. iPhone Safari: Share > Add to Home Screen. Once assets have cached, core screens work without a server connection. Keep JSON backups; browser storage may be cleared. Do not publish personal backups in the repository.

## Setup
Add weekly lectures, then create routes with one stage per line. Unknown durations stay blank; if any are unknown the initial total is 60 minutes. For a walking route use Walking | 15; for microbus use separate waiting, riding | 5, and final walking stages. Set preparation and arrival buffers. Record journeys only while safely stopped. Use calendar export for departure reminders.

## Limits
This is a working MVP, not full production acceptance. Plain JavaScript chosen to avoid dependency installation. Arabic navigation and RTL are partial; no complete Arabic translation. No dedicated station database, map integration, stage-specific learning, model version history, calibrated risk, stage-aware rerouting, timestamp editing, full analytics, notification scheduling, demo mode, complete import schema validation or full onboarding wizard. Route comparison uses whole-trip estimates; schedule overrides replace the day's schedule. No physical-device testing or live deployment. Six Node unit tests passed; offline installation and persistence require additional browser/device verification.

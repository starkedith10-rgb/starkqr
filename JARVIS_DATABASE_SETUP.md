# JARVIS PostgreSQL persistence

JARVIS uses PostgreSQL for durable monitoring state and a compact event history. The application creates its tables automatically at startup.

## Render setup

1. In the Render dashboard, create a PostgreSQL database. Choose a region compatible with the web service and review the current plan/pricing before creating it.
2. Open the database details and copy its **Internal Database URL**.
3. Open the `starkqr` web service, go to **Environment**, and add:
   - `DATABASE_URL` = the Internal Database URL copied above.
   - `DATABASE_SSL` = leave unset for Render's internal database URL. Set to `true` only if you deliberately use an external SSL connection.
4. Save the environment changes and redeploy the service.
5. Check `https://starkqr-oq7x.onrender.com/healthz`. It should report `monitoringDatabase.configured: true` and `monitoringDatabase.connected: true`.

## What is stored

- Current operator state: module, page, last seen, last scan, typing/idle state, daily scan count, and error count.
- Event history: successful scans, errors, logins, logouts, LR completion, and changes in presence state.
- Monitoring thresholds configured with `/setidle` and `/seterrors`.

Repeated 15-second presence heartbeats refresh the operator's current state but are not each added to the event-history table. Serial-number and LPN values are not stored by this persistence layer.

## Tables created automatically

- `jarvis_operator_state`
- `jarvis_monitor_events`
- `jarvis_settings`

If `DATABASE_URL` is not configured, the service continues to run in memory-only mode and logs a warning. PostgreSQL connection failures do not intentionally block scanner telemetry; the service retries the database connection during monitoring checks.

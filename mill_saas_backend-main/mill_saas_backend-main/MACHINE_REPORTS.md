# Customer machine reports

Machine-wise reporting is part of the customer application's existing Reports module. It uses persisted `MachineReading` records; no sample or synthetic readings are inserted.

## Endpoints

Both endpoints require the customer JWT in `x-access-token`:

- `GET /api/web/machines/reports/machines` returns only non-deleted machines available to the authenticated user. Administrators receive their customer's machines; workers receive only the machine IDs assigned on their `CustomerUser.machineIds` field. The response includes location when available, the reading range, customer name, role, and reporting time zone.
- `GET /api/web/machines/reports/data` returns hourly, per-lot totals for selected authorized machines.

The report endpoint accepts a `period` of `today` or `lastMonth` for workers. Customer administrators may also use `month`, `firstHalf`, `secondHalf`, and `custom`. Monthly periods use `month` (1–12) and `year`; custom periods use `fromDate`, `fromTime`, `toDate`, and `toTime` in `YYYY-MM-DD` / `HH:mm` form. The ending minute is inclusive. Repeat `machineId` for a multi-machine selection; `machineId=all` is customer-administrator-only. The backend derives the customer and role from the authenticated user record and rejects machines outside that customer's account.

Platform administrators use the following endpoints with the platform-admin JWT:

- `GET /api/web/machines/reports/admin/machines?customerId=...` lists the selected non-deleted customer's machines and available reading ranges.
- `GET /api/web/machines/reports/admin/data` returns authorized machine summaries for that customer. It accepts repeated `machineId` parameters or `machineId=all`, and periods `day`, `time`, `month`, `firstHalf`, `secondHalf`, or `custom`. A daily selection uses `date=YYYY-MM-DD`; a time selection uses `date`, `fromTime`, and `toTime`; monthly/half-month selections use `month` and `year`; custom ranges use `fromDate`, `fromTime`, `toDate`, and `toTime`.
- `GET /api/web/machines/reports/admin/pdf` applies the same authorization, date validation, and calculations, then streams a PDF with a separate machine section for multi-machine exports.

The admin endpoints verify the customer exists and query machine records only within that customer. The platform-admin middleware is applied at the route; customer JWTs cannot use these endpoints.

Worker machine assignments are stored as machine ID strings in `CustomerUser.machineIds`. The protected customer-user create/update endpoints accept this array for worker accounts and validate every ID against the user's customer. Administrators inherit access to all non-deleted machines in their customer; worker accounts with no assignments receive no machine-reading access.

The legacy `POST /api/web/machines/report` remains available for the existing Reports page, but derives its customer scope from the authenticated user rather than trusting a supplied `customerId`. It requires a `period` query parameter. Workers are limited server-side to `today` and `lastMonth`; the backend calculates those boundaries in the customer's reporting time zone and ignores client-supplied range boundaries. Administrators retain the legacy date-range filters.

## Time zone and hourly totals

Customer records now have a `reportingTimezone` field, defaulting to `Asia/Kolkata`. Configure or update it through the existing protected customer create/update API using a valid IANA time-zone name. `SDAS_REPORT_TIMEZONE` is a fallback for older records without that field.

Date boundaries are calculated on the backend in the customer time zone. Daily reports include 24 rows (`00`–`23`); longer reports use one row per date/hour. Per-lot production is calculated from sequential `accumulatedWeight` counter differences, using the last reading before the selected range as a baseline when available. A counter reset is treated as a new counter value. If no baseline exists, the first reading establishes a baseline and its unknown prior production is not invented. Missing hours show zero; empty reports use an empty indicator in the PDF.

Reports are limited to 100,000 readings and 100,000 hourly output rows per request. Larger requests return an explicit error and should be narrowed.

## PDF

The Customer frontend builds the preview and downloadable PDF using its existing `jspdf` and `jspdf-autotable` dependencies. The Admin frontend previews and downloads the backend-generated PDF from the platform-admin-only endpoint. Tables identify each machine and customer, show date/hour and per-lot columns, use a black header and total row, repeat headers across pages, include totals, and number pages.

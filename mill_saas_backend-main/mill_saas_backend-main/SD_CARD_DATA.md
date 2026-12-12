# SD Card Data integration

The source does not contain a controller SD Card endpoint or a representative TXT file. The existing machine communication model describes Modbus TCP and the backend also uses AWS IoT; neither proves that the SD Card can currently be read over Wi-Fi/Ethernet. This integration is therefore an adapter contract, not a claim of tested hardware connectivity. The customer app uses only backend requests; browser code never contacts a private controller.

## Gateway contract

Configure these values only in the backend process environment:

| Variable | Required | Meaning |
| --- | --- | --- |
| `SDCARD_GATEWAY_URL` | Yes | Controller/gateway origin, e.g. `http://192.168.1.50:8080`. Must not contain embedded credentials. |
| `SDCARD_HEALTH_PATH` | Yes | Absolute gateway health path. Must return a successful HTTP status while reachable. |
| `SDCARD_DATA_PATH` | Yes | Absolute TXT export path. Backend calls it with `machineId`, `from`, and `to` query parameters. |
| `SDCARD_CONNECTION_TYPE` | Yes | `wifi` or `ethernet`; describes the configured local-network connection. |
| `SDCARD_GATEWAY_TOKEN` | No | Optional bearer credential sent by the backend only. |
| `SDCARD_TIMEOUT_MS` | No | Request timeout, default 5000; bounded to 1000–30000 ms. |
| `SDCARD_RETRY_COUNT` | No | Network retry count, default 2; bounded to 0–5. |
| `SDCARD_MAX_FILE_BYTES` | No | Maximum TXT response size, default 20 MiB; bounded to 100 MiB. |
| `SDCARD_MAX_RECORDS` | No | Maximum parsed records per machine fetch, default 500000. |

`SDCARD_DATA_PATH` must return the TXT content as the HTTP response body. The configured API must select the requested machine and date range (or return a file that contains the requested machine; other machine rows are rejected by the parser). The gateway must not accept arbitrary filesystem paths from the client. The service never accepts a URL or file path from Angular.

The health endpoint and export path above are configurable because no controller API was found in the repository. Confirm their methods, authentication, query names, response size, content type, and network behavior with the controller/gateway vendor before configuring them.

## TXT parser configuration

The parser intentionally refuses to interpret files until their layout has been confirmed:

| Variable | Required | Meaning |
| --- | --- | --- |
| `SDCARD_TXT_DELIMITER` | Yes | One delimiter character, or `\t` for tab. |
| `SDCARD_TXT_TIMESTAMP_FORMAT` | Yes | `ISO`, `epoch`, or a Day.js custom-parse format such as `DD-MM-YYYY HH:mm:ss`. |
| `SDCARD_TXT_TIMEZONE` | For timezone-less/custom timestamps | IANA timezone used to interpret timestamps without an offset, e.g. `Asia/Kolkata`. |
| `SDCARD_TXT_HAS_HEADER` | Yes | Set to `true` to map recognized header labels; otherwise set to `false` and specify columns. |
| `SDCARD_TXT_COLUMNS` | When no header | Ordered comma-separated canonical fields: `machineId,timestamp,lotNumber,liveWeight,accumulatedWeight,setValue`. Omit fields not present in the real format. Must include machine ID, timestamp, and at least one reading field. |

For example only, if a verified sample is tab-delimited, headerless, contains epoch seconds and the listed columns in that order, set those values accordingly. Do not copy this example without checking a real SD Card file. The parser processes the stream in batches, rejects malformed/mismatched rows, treats blank measurements as missing, and deduplicates persisted records by row hash.

## Customer authorization and roles

`GET /api/web/machines/sdcard/machines`, `/status`, and `/records` require the existing customer JWT (`x-access-token`). The backend looks up the authenticated customer user, derives their customer ID, and verifies each requested machine belongs to that account; it ignores caller-supplied customer IDs. Existing customer users default to `worker`. The backend-admin-protected customer-user create/update endpoints accept `role: "admin"` or `"worker"`; only customer administrators receive all-machine/monthly controls. Roles are authorization metadata, not trusted from browser storage.

The existing machine model has customer-level ownership but no individual worker-to-machine assignment relation. Accordingly, “authorized machines” currently means all non-deleted machines assigned to that customer. If individual worker assignments are required, add an assignment model before narrowing worker visibility.

When the gateway is not configured/reachable, the page reports it as offline and can show only records already cached in the configured MongoDB database. The local development database is in-memory and its cache is lost on backend restart.

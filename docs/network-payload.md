# Cave network payload (protocol 13)

The shared state retains `cave` as a JSON string containing the common expedition/surface header and sector 1. Created sectors 2 and 3 are separately encoded string entries in `caveLevels`. The local co-op and online clients both use `readSnapshot()` to merge the relevant sector into the common header. Existing direct sector-1 reads continue to work; legacy combined plain snapshots are also readable for fixtures. Server and client must both use protocol 13. This does **not** change solo save format, simulation state, private bag views, positions, collision, weapon aiming, animation timing, or numeric precision.

## Measured shared schema bytes

Seed 54, all three levels instantiated, deterministic fixture changes one enemy's x coordinate in the selected level(s). Colyseus encoder patch byte lengths, excluding WebSocket frame overhead; baseline is the former combined cave string and the updated version uses separate entries.

| Changed floors | Before | After | Savings |
|---|---:|---:|---:|
| 1 | 10,445 | 4,429 | 58% |
| 2 | 10,449 | 2,943 | 72% |
| 3 | 10,453 | 3,074 | 71% |
| 2 + 3 | 10,451 | 6,013 | 42% |
| all | 10,452 | 10,443 | negligible |

Initial full shared state in the same fixture remains approximately 12.3 KB (12,284 -> 12,281 B). Unchanged schema yields a 0-byte patch in this isolated fixture. A real SDK test walks two clients through the cave entrances into sectors 2 and 3, freezes unrelated simulation ticks, then changes one sector: exact outgoing sector-3 patch was 4,054 B to each client in that run, including packet type and encoder overhead. Both peers retain complete other levels, and a late join gets both initialized depth entries. The optimization avoids repeated *unchanged* floors; clients still receive shared updated floor entries, not individual visibility-filtered payloads. Normal movement/timers or multiple active floors can still generate additional bytes.

Server initialization preallocates `Encoder.BUFFER_SIZE` to at least 64 KiB, comfortably above the observed initial schema expansion to 24 KiB; the SDK can still grow it if needed. No fields are dropped or rounded. This is a bandwidth/allocation optimization, not a measured browser frametime claim.

Regression: `node --test server/cave-payload.test.js` checks exact snapshot equality, stale floor cleanup, payload reduction, real SDK peers, version rejection, and private bag isolation.

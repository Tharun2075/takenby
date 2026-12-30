# The count of paid calls in a real store

Render's free Key Value store is Redis compatible. So we ran the app against a real Valkey 7.2.14 on our own computer, on
30 and 31 December 2026. Nothing went online: recorded answers stand in for the router, and a "paid call" here is one that
reached that stand-in. **It was not run on Render**, which runs Valkey 8.

## Do it again

You need Node 22.18 or newer and the program `valkey-server` or `redis-server`. On Debian or Ubuntu the package is
`valkey-server`. No key and no account are needed. Each script starts a store of its own on 127.0.0.1, in memory only,
and stops it at the end.

```
npm ci
node tests/real-store.ts "$(command -v valkey-server)"
node tests/real-store-app.ts "$(command -v valkey-server)"
```

The first tests the counting alone and takes a few seconds. The second starts the whole app as web processes of its own and
asks them over HTTP; it takes about 80 seconds. Its second word may be the folder of another version of the code, and its
third another port (6401 by default). It ends with 1 when something is not as it should be.

## What came out

The same for `step-7b` (7b1f42b) and for `small-7c` (b343b7a): 60 lines ok and one finding. The full output for `step-7b` is
in [real-store-output.txt](real-store-output.txt).

| Case | Result |
| --- | --- |
| 1. Empty store | No paid call. The page and `/healthz` say that the count is empty |
| 2. Store restarted without its data while the app runs | No paid call from then on, also after the app was restarted. Open again only after `npm run open-count` |
| 3. Store silent (SIGSTOP) | No paid call. `/healthz` answers 200 at once when the silence is known. **The first check waits, see below** |
| 3. Store gone | No paid call. Free checks in their normal time, `/healthz` 200 at once |
| 4. Limit raised from 4 to 10 with 4 used, app restarted | Still open, still 4 used, then exactly 6 more. For the day and for the event |
| 5. 2 and 40 checks at once near the limit, one process | Exactly the calls that were left, in each of 90 rounds. For the day, the event and one visitor |
| 6. The same with two processes on one store | The same, in each of 90 rounds |

In 5 and 6 the store's own number was equal to the calls that were made, every time.

## The finding

When the store goes silent, the first check after that starts its free checks 1.5 seconds late (1,511 ms instead of 4). The
app first asks the store how many new names this visitor had today, and waits the 1.5 seconds that any answer of the store
may take. Then the connection counts as broken, and the next eight checks, one a second, were as fast as ever. No paid call
was made. The code was not changed for it.

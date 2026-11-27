/** The store's time zone. Servers (Vercel) run in UTC; tags and file names use shop time. */
export const STORE_TIME_ZONE = 'Asia/Kolkata';

/**
 * A Date whose *local* getters (getMonth, getHours, …) show the wall-clock time in the store's time
 * zone, whatever the server's zone is. Feed it to fileStamp() / the Mfd line, never store it.
 */
export function storeWallClock(d: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: STORE_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return new Date(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
}

import { procitajPrivolu } from "@/lib/privola";

/**
 * Šalje standardni Meta Pixel događaj (`fbq('track', ...)`).
 * Ne radi ništa ako se izvršava izvan preglednika, ako `window.fbq` ne postoji
 * ili ako posjetitelj nije dao privolu za kolačiće (`kz_cookie_consent !== 'prihvaceno'`).
 *
 * Vraća `true` ako je događaj poslan, odnosno `false` ako je preskočen.
 */
export function trackMeta(
  event: string,
  params?: Record<string, unknown>,
  eventId?: string,
): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.fbq !== "function") return false;
  if (procitajPrivolu() !== "prihvaceno") return false;

  if (eventId) {
    window.fbq("track", event, params ?? {}, { eventID: eventId });
  } else if (params) {
    window.fbq("track", event, params);
  } else {
    window.fbq("track", event);
  }
  return true;
}

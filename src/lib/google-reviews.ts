/**
 * Dohvat Google recenzija i prosječne ocjene preko Google Places API (New).
 *
 * Rezultat se kešira 12 sati u Next.js Data Cacheu (~60 poziva/mjesečno po jeziku,
 * potpuno unutar besplatne kvote Google Maps Platforme). Ako varijable okruženja
 * nisu postavljene ili Google API nije dostupan, vraća `null` bez rušenja stranice.
 */
import { env } from "@/lib/env";
import type { Locale } from "@/i18n";

export interface GoogleRecenzija {
  id: string;
  autor: string;
  autorUrl: string | null;
  slikaUrl: string | null;
  ocjena: number;
  tekst: string;
  relativnoVrijeme: string;
  objavljeno: string | null;
}

export interface GoogleRecenzijePodaci {
  ocjena: number;
  brojRecenzija: number;
  googleMapsUrl: string;
  ostaviRecenzijuUrl: string;
  recenzije: GoogleRecenzija[];
}

interface PlacesApiReview {
  name?: string;
  relativePublishTimeDescription?: string;
  rating?: number;
  text?: { text?: string; languageCode?: string };
  originalText?: { text?: string; languageCode?: string };
  authorAttribution?: {
    displayName?: string;
    uri?: string;
    photoUri?: string;
  };
  publishTime?: string;
}

interface PlacesApiResponse {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: PlacesApiReview[];
}

const CACHE_SEKUNDI = 60 * 60 * 12; // 12 sati
const TIMEOUT_MS = 4000;

export async function dohvatiGoogleRecenzije(locale: Locale = "hr"): Promise<GoogleRecenzijePodaci | null> {
  if (!env.googleReviewsAktivno) return null;

  const placeId = env.googlePlaceId;
  const apiKey = env.googlePlacesApiKey;
  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${locale}`;

  try {
    const res = await fetch(url, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri",
      },
      next: { revalidate: CACHE_SEKUNDI },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      console.error(`[google-reviews] Places API vratio ${res.status}`);
      return null;
    }

    const data = (await res.json()) as PlacesApiResponse;
    const ocjena = typeof data.rating === "number" ? data.rating : 0;
    const brojRecenzija = typeof data.userRatingCount === "number" ? data.userRatingCount : 0;

    if (ocjena <= 0 || brojRecenzija <= 0) return null;

    const recenzije: GoogleRecenzija[] = (data.reviews ?? [])
      .map((r, i) => {
        const tekst = (r.text?.text ?? r.originalText?.text ?? "").trim();
        return {
          id: r.name ?? `review-${i}`,
          autor: r.authorAttribution?.displayName?.trim() || "Google korisnik",
          autorUrl: r.authorAttribution?.uri ?? null,
          slikaUrl: r.authorAttribution?.photoUri ?? null,
          ocjena: typeof r.rating === "number" ? Math.min(5, Math.max(1, Math.round(r.rating))) : 5,
          tekst,
          relativnoVrijeme: r.relativePublishTimeDescription?.trim() ?? "",
          objavljeno: r.publishTime ?? null,
        };
      })
      // Prikazujemo recenzije koje imaju tekst (Google API vraća najviše 5 najrelevantnijih).
      .filter((r) => r.tekst.length > 0);

    const googleMapsUrl =
      data.googleMapsUri || `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;

    return {
      ocjena,
      brojRecenzija,
      googleMapsUrl,
      ostaviRecenzijuUrl: env.reviewUrl,
      recenzije,
    };
  } catch (err) {
    console.error("[google-reviews] Greška pri dohvatu Google recenzija:", err);
    return null;
  }
}

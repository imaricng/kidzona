import { createHash } from "node:crypto";
import { env } from "@/lib/env";

/** Trenutna stabilna verzija Meta Graph API-ja. */
export const META_GRAPH_API_VERSION = "v27.0";

const META_CAPI_TIMEOUT_MS = 3000;

export function sha256Hex(vrijednost: string): string {
  return createHash("sha256").update(vrijednost, "utf8").digest("hex");
}

export function normalizirajEmailZaMeta(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Normalizira broj telefona za Meta CAPI: ostavlja samo znamenke i
 * pretvara hrvatski lokalni prefiks (`0...`) u međunarodni (`385...`).
 */
export function normalizirajTelefonZaMeta(phone: string): string {
  const znamenke = phone.replace(/\D+/g, "");
  if (!znamenke) return "";
  if (znamenke.startsWith("00")) return znamenke.slice(2);
  if (znamenke.startsWith("0")) return `385${znamenke.slice(1)}`;
  return znamenke;
}

export interface MetaLeadCapiParams {
  eventId: string;
  eventSourceUrl: string;
  email?: string | null;
  phone?: string | null;
  clientIpAddress?: string | null;
  clientUserAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  value: number;
  currency?: string;
  contentName: string;
  contentCategory: string;
}

/**
 * Šalje `Lead` događaj na Meta Conversions API (server-side).
 * Koristi se isključivo na poslužitelju i samo ako je klijent dao GDPR privolu.
 * Ako `META_CAPI_TOKEN` nije postavljen, tiho preskače.
 * Nikada ne baca iznimku — rezervacija mora uspjeti i ako Meta ne odgovori.
 */
export async function posaljiMetaLeadCapi(params: MetaLeadCapiParams): Promise<void> {
  const token = env.metaCapiToken;
  const pixelId = env.metaPixelId;
  if (!token || !pixelId) return;

  const userData: Record<string, unknown> = {};

  if (params.email) {
    const normEmail = normalizirajEmailZaMeta(params.email);
    if (normEmail) userData.em = [sha256Hex(normEmail)];
  }

  if (params.phone) {
    const normPhone = normalizirajTelefonZaMeta(params.phone);
    if (normPhone) userData.ph = [sha256Hex(normPhone)];
  }

  if (params.clientIpAddress && params.clientIpAddress !== "nepoznat") {
    userData.client_ip_address = params.clientIpAddress;
  }
  if (params.clientUserAgent) {
    userData.client_user_agent = params.clientUserAgent;
  }
  if (params.fbp) {
    userData.fbp = params.fbp;
  }
  if (params.fbc) {
    userData.fbc = params.fbc;
  }

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: "Lead",
        event_time: Math.floor(Date.now() / 1000),
        event_id: params.eventId,
        action_source: "website",
        event_source_url: params.eventSourceUrl,
        user_data: userData,
        custom_data: {
          value: params.value,
          currency: params.currency ?? "EUR",
          content_name: params.contentName,
          content_category: params.contentCategory,
        },
      },
    ],
  };

  if (env.metaTestEventCode) {
    payload.test_event_code = env.metaTestEventCode;
  }

  const url = `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(META_CAPI_TIMEOUT_MS),
    });

    if (!res.ok) {
      const tekst = await res.text().catch(() => "");
      console.error(`[Meta CAPI] Neuspješan odgovor (${res.status}):`, tekst.slice(0, 500));
    }
  } catch (err) {
    console.error("[Meta CAPI] Greška pri slanju Lead događaja:", err);
  }
}

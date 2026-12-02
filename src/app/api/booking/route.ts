import { NextRequest, NextResponse } from "next/server";
import { bookingSchema } from "@/lib/validation";
import { posaljiUpit, NeispravnaRezervacijaError } from "@/lib/reservations";
import { rateLimit, dohvatiIp } from "@/lib/rate-limit";
import { posaljiMetaLeadCapi } from "@/lib/meta-capi";
import { env } from "@/lib/env";

/**
 * POST /api/booking
 * Prima upit za proslavu s weba: provjerava podatke, sprema upit (ne zauzima
 * termin), povezuje bazu obitelji i šalje obavijest kupcu i osoblju.
 * Administrator upit zatim odobrava, uređuje ili odbija.
 */
export async function POST(req: NextRequest) {
  // Rate-limit: najviše 10 upita u 5 minuta po IP-u.
  const ip = dohvatiIp(req.headers);
  if (!rateLimit(`booking:${ip}`, 10, 5 * 60_000).dozvoljeno) {
    return NextResponse.json({ error: "Previše pokušaja. Pokušajte za nekoliko minuta." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Neispravan zahtjev" }, { status: 400 });
  }

  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) {
    const prvaGreska = parsed.error.errors[0]?.message ?? "Neispravni podaci";
    return NextResponse.json({ error: prvaGreska, detalji: parsed.error.flatten() }, { status: 422 });
  }

  try {
    const r = await posaljiUpit(parsed.data);

    // Server-side Meta Conversions API (samo uz izričitu privolu za kolačiće).
    // Greška ili timeout Meta API-ja nikad ne smije srušiti rezervaciju.
    if (parsed.data.metaConsent === true) {
      const cijenaEur =
        !r.package.cijenaPoDogovoru && r.totalCents > 0
          ? Number((r.totalCents / 100).toFixed(2))
          : 200;
      const eventSourceUrl = req.headers.get("referer") || `${env.appUrl}/rezervacija`;
      await posaljiMetaLeadCapi({
        eventId: r.id,
        eventSourceUrl,
        email: r.email,
        phone: r.phone,
        clientIpAddress: ip,
        clientUserAgent: req.headers.get("user-agent"),
        fbp: req.cookies.get("_fbp")?.value ?? null,
        fbc: req.cookies.get("_fbc")?.value ?? null,
        value: cijenaEur,
        currency: "EUR",
        contentName: r.package.name,
        contentCategory: r.room.name,
      });
    }

    // Ključ otvara stranicu potvrde (kodovi idu redom pa sam kod nije dovoljan).
    return NextResponse.json({ ok: true, id: r.id, code: r.code, kljuc: r.qrToken });
  } catch (e) {
    if (e instanceof NeispravnaRezervacijaError) {
      return NextResponse.json({ error: e.message, code: "NEISPRAVNA_REZERVACIJA" }, { status: 422 });
    }
    console.error("Pogreška pri slanju upita:", e);
    return NextResponse.json({ error: "Došlo je do pogreške. Pokušajte ponovno." }, { status: 500 });
  }
}

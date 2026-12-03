import { bezKontakta, nedostajuciPodaci } from "@/lib/nepotpuno";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { hr, brojDjece } from "@/i18n/hr";
import { danaDo, kadaJe, formatDatumDugi, formatDatumVrijeme, formatEur } from "@/lib/format";
import { lokalniISO } from "@/lib/slots";
import { STATUSI_ZAUZIMAJU_TERMIN } from "@/lib/statusi";
import { zahtijevajOsoblje } from "@/lib/admin-sesija";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { DostupnostBadge } from "@/components/admin/DostupnostBadge";
import { IzvorBadge } from "@/components/admin/IzvorBadge";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { GumbSlanja } from "@/components/admin/GumbSlanja";
import { RezervacijaForma } from "@/components/admin/RezervacijaForma";
import { PosaljiPozivnicuWhatsapp } from "@/components/admin/PosaljiPozivnicuWhatsapp";
import { oznaciWhatsappPozivnicu } from "../../pozivnice/akcije";
import { nedavnoPoslano, posaljiIZabiljezi } from "@/lib/notifications";
import { predlozakPodsjetnika, predlozakZahvale } from "@/lib/notifications/templates";
import { otkaziRezervaciju, izdajRacun, posaljiPozivnicu, podaciZaPoruku, UKLJUCI } from "@/lib/reservations";
import { ukloniProslavuIzKalendara } from "@/lib/kalendar";
import { dodijeliBodoveLojalnosti } from "@/lib/automation";
import { pozivnicaUrl, slikaPozivniceUrl } from "@/lib/pozivnica";
import {
  porukaPodsjetnika,
  porukaPotvrde,
  porukaPozivnice,
  porukaUpita,
  porukaZahvale,
  porukaZauzetTermin,
  whatsappVeza,
} from "@/lib/whatsapp";
import { predlozakZaProslavu } from "@/lib/pozivnica-predlosci";
import { provjeriDostupnostUpita } from "@/lib/dostupnost";
import { odbijUpitAkcija, odobriUpitAkcija, oznaciWhatsappPoruku, prebaciTerminAkcija, spremiIzmjene } from "../akcije";
import { WhatsAppGumb } from "@/components/admin/WhatsAppGumb";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

const KANALI: Record<string, string> = { email: "e-pošta", sms: "SMS", whatsapp: "WhatsApp", kalendar: "kalendar" };
const STATUSI_PORUKA: Record<string, string> = {
  poslano: "poslano",
  greska: "NIJE USPJELO",
  logirano: "samo zapisano (slanje nije uključeno)",
  rucno: "poslalo osoblje",
};

const PORUKE: Record<string, string> = {
  odobreno: "✅ Upit je odobren — termin je zauzet, a kupac je dobio potvrdu.",
  odbijeno: "Upit je odbijen i kupac je obaviješten.",
  spremljeno: "✅ Rezervacija je spremljena.",
  prebaceno: hr.admin.terminPrebacen,
};

/** Kratka oznaka udaljenosti predloženog termina od traženog datuma. */
function oznakaPomaka(razlikaDana: number): string {
  if (razlikaDana === 0) return "isti dan";
  const abs = Math.abs(razlikaDana);
  const jedinica = abs === 1 ? "dan" : "dana";
  return razlikaDana < 0 ? `${abs} ${jedinica} ranije` : `${abs} ${jedinica} kasnije`;
}

// Statusne radnje koje se bilježe (tip u dnevniku je `radnja-<status>`).
const RADNJE_STATUSA: Record<string, string> = { placeno: "Označeno plaćeno", zavrseno: "Označeno završeno" };

// --- Server actions ---------------------------------------------------
async function promijeniStatus(code: string, status: string) {
  "use server";
  await zahtijevajOsoblje();
  const r = await prisma.reservation.findUniqueOrThrow({ where: { code } });
  // Paket s cijenom po dogovoru: bez upisanog iznosa nema što naplatiti ni fiskalizirati.
  if (status === "placeno" && r.totalCents <= 0) {
    redirect(`/admin/rezervacije/${code}?greska=${encodeURIComponent("Najprije upišite dogovorenu cijenu (uređivanje niže), pa označite plaćeno.")}`);
  }
  // Kod plaćanja uživo: kad osoblje označi "plaćeno", evidentira se uplata,
  // bilježi se plaćanje i izdaje fiskalizirani račun.
  if (status === "placeno") {
    const preostalo = r.totalCents - r.paidCents;
    if (preostalo > 0) {
      await prisma.payment.create({
        data: { reservationId: r.id, provider: "gotovina", amountCents: preostalo, kind: "puni-iznos", status: "uspjesno" },
      });
    }
    await prisma.reservation.update({ where: { code }, data: { status, paidCents: r.totalCents } });
    await izdajRacun(r.id);
  } else {
    await prisma.reservation.update({ where: { code }, data: { status } });
  }
  // Bodovi lojalnosti idu jednom, kad proslava prvi put postane završena (inače ih dodijeli večernja automatika).
  if (status === "zavrseno" && r.status !== "zavrseno") await dodijeliBodoveLojalnosti(r.familyId);
  // Otkazan termin oslobađa i kalendar igraonice.
  if (status === "otkazano") await ukloniProslavuIzKalendara(code);
  // Trag radnje osoblja — pod „Radnje" se vidi kad je zadnji put izvršena.
  if (RADNJE_STATUSA[status]) {
    await prisma.notificationLog.create({
      data: { type: `radnja-${status}`, channel: "admin", recipient: "—", subject: RADNJE_STATUSA[status], body: RADNJE_STATUSA[status], reservationId: r.id, status: "rucno" },
    });
  }
  revalidatePath(`/admin/rezervacije/${code}`);
}

async function posaljiPodsjetnik(code: string) {
  "use server";
  await zahtijevajOsoblje();
  const r = await prisma.reservation.findUniqueOrThrow({ where: { code }, include: UKLJUCI });
  if (!r.email) redirect(`/admin/rezervacije/${code}?greska=${encodeURIComponent("Rezervacija nema upisanu adresu e-pošte.")}`);
  // Tekst se ravna prema stvarnom broju dana do proslave ("sutra", "za 7 dana"…).
  const dana = danaDo(r.date);
  if (dana < 0) redirect(`/admin/rezervacije/${code}?greska=${encodeURIComponent("Proslava je već prošla — podsjetnik nije poslan.")}`);
  if (await nedavnoPoslano(r.id, "podsjetnik-rucno")) return;
  const p = predlozakPodsjetnika(podaciZaPoruku(r), dana);
  // Zaseban tip da ručni podsjetnik ne blokira automatske (7 dana i dan prije).
  await posaljiIZabiljezi({ tip: "podsjetnik-rucno", kanal: "email", primatelj: r.email, naslov: p.naslov, tijelo: p.tijelo, reservationId: r.id });
  revalidatePath(`/admin/rezervacije/${code}`);
}

async function posaljiZahvalu(code: string) {
  "use server";
  await zahtijevajOsoblje();
  const r = await prisma.reservation.findUniqueOrThrow({ where: { code }, include: { room: true, secondRoom: true, package: true } });
  const p = predlozakZahvale(
    { code: r.code, parentName: r.parentName, childName: r.childName, date: r.date, slotStart: r.slotStart, slotEnd: r.slotEnd, roomName: r.room.name, packageName: r.package.name, numChildren: r.numChildren, totalCents: r.totalCents, depositCents: r.depositCents },
    env.reviewUrl,
  );
  if (await nedavnoPoslano(r.id, "zahvala")) return;
  await posaljiIZabiljezi({ tip: "zahvala", kanal: "email", primatelj: r.email, naslov: p.naslov, tijelo: p.tijelo, reservationId: r.id });
  revalidatePath(`/admin/rezervacije/${code}`);
}

/** Ručno (ponovno) slanje digitalne pozivnice roditelju e-poštom. */
async function posaljiPozivnicuAkcija(code: string) {
  "use server";
  await zahtijevajOsoblje();
  const r = await prisma.reservation.findUniqueOrThrow({
    where: { code },
    include: { room: true, secondRoom: true, package: true, theme: true, addOns: { include: { addOn: true } } },
  });
  const ishod = await posaljiPozivnicu(r, true);
  revalidatePath(`/admin/rezervacije/${code}`);
  if (!ishod.ok) redirect(`/admin/rezervacije/${code}?greska=${encodeURIComponent(ishod.poruka)}`);
}

async function otkaziUzPovrat(code: string) {
  "use server";
  await zahtijevajOsoblje();
  await otkaziRezervaciju(code, true);
  revalidatePath(`/admin/rezervacije/${code}`);
}

export default async function RezervacijaDetalj({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ poruka?: string; greska?: string }>;
}) {
  const { code } = await params;
  const { poruka, greska } = await searchParams;
  const [r, sobe, paketi, teme] = await Promise.all([
    prisma.reservation.findUnique({
      where: { code },
      include: {
        room: true, secondRoom: true, package: true, theme: true,
        addOns: { include: { addOn: true } },
        invoices: true, payments: true, waiver: true, checkIn: true,
        staff: { include: { staff: true } },
        notifications: { orderBy: { createdAt: "desc" } },
        family: { include: { children: true } },
      },
    }),
    prisma.room.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.package.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.theme.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  if (!r) notFound();
  const racun = r.invoices[0];
  const jeUpit = r.status === "upit";
  const potvrdjena = STATUSI_ZAUZIMAJU_TERMIN.includes(r.status);
  const mozeUredivati = r.status !== "otkazano" && r.status !== "odbijeno";
  const nedostaje = nedostajuciPodaci(r);
  // Pozivnice: poveznica, WhatsApp broj roditelja i postoji li predložak za temu/igraonicu.
  const vezaPozivnice = pozivnicaUrl(env.appUrl, r.qrToken);
  // WhatsApp poruke se ne šalju s poslužitelja — pripremamo tekst, osoblje klikne i pošalje.
  const zaPoruku = {
    parentName: r.parentName,
    childName: r.childName,
    code: r.code,
    date: r.date,
    slotStart: r.slotStart,
    slotEnd: r.slotEnd,
    roomName: r.secondRoom ? `${r.room.name} + ${r.secondRoom.name}` : r.room.name,
  };
  const danaDoProslave = danaDo(r.date);
  const [predlozak, dostupnost] = await Promise.all([
    predlozakZaProslavu(r.themeId, r.roomId),
    jeUpit
      ? provjeriDostupnostUpita({
          id: r.id,
          date: r.date,
          slotStart: r.slotStart,
          slotEnd: r.slotEnd,
          durationMin: r.package.durationMin,
          roomId: r.roomId,
          secondRoomId: r.secondRoomId,
        })
      : Promise.resolve(null),
  ]);
  const wa = {
    upit: whatsappVeza(r.phone, porukaUpita(zaPoruku)),
    zauzetTermin: dostupnost && !dostupnost.slobodan ? whatsappVeza(r.phone, porukaZauzetTermin(zaPoruku, dostupnost.prijedlozi)) : null,
    potvrda: whatsappVeza(r.phone, porukaPotvrde(zaPoruku, `${env.appUrl}/potvrda/${r.code}?k=${r.qrToken}`)),
    podsjetnik: whatsappVeza(r.phone, porukaPodsjetnika(zaPoruku, danaDoProslave)),
    zahvala: whatsappVeza(r.phone, porukaZahvale(zaPoruku, env.reviewUrl)),
    pozivnica: whatsappVeza(r.phone, porukaPozivnice(vezaPozivnice, r.childName)),
  };

  // Radnje osoblja bilježe se uz poruke, ali na popisu poruka ne pripadaju.
  const poruke = r.notifications.filter((n) => !n.type.startsWith("radnja-"));
  /** Zadnji zapis (popis je od najnovijeg) koji odgovara radnji, za „Zadnji put: …". */
  const zadnje = (tipovi: string[], kanal: string) => r.notifications.find((n) => tipovi.includes(n.type) && n.channel === kanal) ?? null;
  const zadnjaUplata = r.payments
    .filter((pl) => pl.status === "uspjesno")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  // Pregled poruka točno kakve će roditelj dobiti.
  const podaciEmail = podaciZaPoruku(r);
  const pregled = {
    podsjetnik: danaDoProslave >= 0 ? predlozakPodsjetnika(podaciEmail, danaDoProslave) : null,
    zahvala: predlozakZahvale(podaciEmail, env.reviewUrl),
    waPotvrda: porukaPotvrde(zaPoruku, `${env.appUrl}/potvrda/${r.code}?k=${r.qrToken}`),
    waPodsjetnik: porukaPodsjetnika(zaPoruku, danaDoProslave),
    waZahvala: porukaZahvale(zaPoruku, env.reviewUrl),
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/rezervacije" className="text-sm text-ink-500 hover:text-ink-800">← {hr.admin.rezervacije}</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold text-ink-900">
          {r.theme?.emoji} {r.code}
        </h1>
        <StatusBadge status={r.status} />
      </div>

      {poruka && PORUKE[poruka] && (
        <p className="mt-4 rounded-2xl bg-mint-500/15 px-4 py-3 text-sm font-medium text-mint-600">{PORUKE[poruka]}</p>
      )}
      {greska && (
        <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">{greska}</p>
      )}

      {/* Rezervacija spremljena bez dijela podataka — podsjetnik što doznati. */}
      {mozeUredivati && nedostaje.length > 0 && (
        <div className="mt-4 rounded-2xl bg-sun-100 px-4 py-3 text-sm text-brand-900 ring-1 ring-sun-400">
          <p className="font-semibold">📝 Nepotpuni podaci — nedostaje: {nedostaje.join(", ")}.</p>
          <p className="mt-0.5 text-xs text-ink-600">
            {bezKontakta(r)
              ? "Nema ni e-pošte ni telefona — kupca se trenutačno ne može kontaktirati. "
              : ""}
            Dopunite ih u odjeljku „Uredi rezervaciju" niže kad ih doznate.
          </p>
        </div>
      )}

      {/* Upit čeka odluku */}
      {jeUpit && (
        <section className="card mt-6 ring-2 ring-sun-400">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-brand-900">📨 Upit čeka odobrenje</h2>
            {dostupnost && <DostupnostBadge slobodan={dostupnost.slobodan} />}
          </div>
          <p className="mt-1 text-sm text-ink-500">
            Poslan {formatDatumVrijeme(r.createdAt)}. Upit još ne zauzima termin. Po potrebi ga najprije uredite (niže),
            zatim odobrite ili odbijte — kupac dobiva obavijest e-poštom.
          </p>

          {/* Automatska provjera dostupnosti traženog termina + prijedlozi slobodnih */}
          {dostupnost && (
            <div
              className={`mt-4 rounded-2xl px-4 py-3 text-sm ring-1 ${
                dostupnost.slobodan
                  ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
                  : "bg-red-50 text-red-900 ring-red-200"
              }`}
            >
              {dostupnost.slobodan ? (
                <p className="font-medium text-emerald-800">{hr.admin.terminSlobodanOpis}</p>
              ) : (
                <div>
                  <p className="font-semibold text-red-800">
                    {dostupnost.razlog === "zatvoreno" && dostupnost.zatvaranje
                      ? `${hr.admin.terminZatvorenoOpis} (${dostupnost.zatvaranje.razlog}).`
                      : hr.admin.terminZauzetOpis}
                  </p>
                  {dostupnost.zauzetoOd && (
                    <p className="mt-1 text-xs text-red-700">
                      Zauzima:{" "}
                      <Link
                        href={`/admin/rezervacije/${dostupnost.zauzetoOd.code}`}
                        className="font-semibold underline hover:text-red-900"
                      >
                        {dostupnost.zauzetoOd.code} · {dostupnost.zauzetoOd.naziv} ({dostupnost.zauzetoOd.slotStart}–{dostupnost.zauzetoOd.slotEnd})
                      </Link>
                    </p>
                  )}

                  <div className="mt-3 border-t border-red-200/80 pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
                      {hr.admin.predlozeniTermini} {zaPoruku.roomName}
                    </p>
                    {dostupnost.prijedlozi.length > 0 ? (
                      <ul className="mt-2 space-y-2">
                        {dostupnost.prijedlozi.map((p) => (
                          <li
                            key={`${p.dateISO}-${p.slotStart}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-ink-800 ring-1 ring-red-100"
                          >
                            <div className="min-w-0">
                              <span className="font-medium">
                                {formatDatumDugi(`${p.dateISO}T12:00:00`)} · {p.slotStart} – {p.slotEnd}
                              </span>
                              <span className="ml-2 text-xs text-ink-500">({oznakaPomaka(p.razlikaDana)})</span>
                            </div>
                            <form action={prebaciTerminAkcija}>
                              <input type="hidden" name="code" value={r.code} />
                              <input type="hidden" name="dateISO" value={p.dateISO} />
                              <input type="hidden" name="slotStart" value={p.slotStart} />
                              <button type="submit" className="btn-secondary !px-3 !py-1 !text-xs">
                                {hr.admin.prebaciNaTermin}
                              </button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-xs text-red-700">{hr.admin.nemaPrijedloga}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {(wa.zauzetTermin || wa.upit) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {wa.zauzetTermin ? (
                <WhatsAppGumb href={wa.zauzetTermin} naziv={hr.admin.whatsappAlternativa} />
              ) : (
                wa.upit && <WhatsAppGumb href={wa.upit} naziv="Javi se roditelju na WhatsApp" />
              )}
            </div>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <form action={odobriUpitAkcija} className="flex flex-col rounded-2xl bg-mint-500/10 p-4">
              <input type="hidden" name="code" value={r.code} />
              <p className="flex-1 text-sm text-ink-700">
                {dostupnost && !dostupnost.slobodan
                  ? "Termin je zauzet — prebacite upit na jedan od slobodnih termina iznad (ili uredite niže) prije odobrenja."
                  : "Odobrenjem se termin zauzima, a kupcu se šalje potvrda s QR kodom."}
              </p>
              <button
                type="submit"
                disabled={Boolean(dostupnost && !dostupnost.slobodan)}
                className={`btn-primary mt-3 w-full ${dostupnost && !dostupnost.slobodan ? "cursor-not-allowed opacity-50" : ""}`}
              >
                ✅ Odobri upit
              </button>
            </form>
            <form action={odbijUpitAkcija} className="rounded-2xl bg-red-50 p-4">
              <input type="hidden" name="code" value={r.code} />
              <label className="label" htmlFor="razlog">Razlog (šalje se kupcu, nije obvezno)</label>
              <textarea id="razlog" name="razlog" rows={2} className="input" placeholder="npr. termin je već zauzet" />
              <ConfirmSubmit poruka={`Odbiti upit ${r.code}? Kupac će dobiti obavijest.`} className="btn-secondary mt-3 w-full !text-red-600">
                Odbij upit
              </ConfirmSubmit>
            </form>
          </div>
        </section>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {/* Detalji */}
        <section className="card">
          <h2 className="font-semibold text-ink-800">Proslava</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <Red n="Datum" v={formatDatumDugi(r.date)} />
            <Red n="Termin" v={`${r.slotStart} – ${r.slotEnd}`} />
            <Red n="Igraonica" v={r.secondRoom ? `${r.room.name} + ${r.secondRoom.name}` : r.room.name} />
            <Red n="Paket" v={`${r.package.name} (${brojDjece(r.numChildren)})`} />
            {r.theme && <Red n="Tema" v={`${r.theme.emoji} ${r.theme.name}`} />}
            <Red n="Slavljenik" v={r.childName ?? "—"} />
            <Red n="Dodaci" v={r.addOns.map((a) => `${a.addOn.name} ×${a.quantity}`).join(", ") || "—"} />
            <Red n="Napomene" v={r.notes || "—"} />
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-400">Izvor</dt>
              <dd className="text-right">
                <IzvorBadge izvor={r} prikaziDetalj />
              </dd>
            </div>
            {(r.utmSource || r.utmMedium || r.utmCampaign || r.utmContent || r.utmTerm || r.gclid || r.fbclid || r.referrer || r.landingPath) && (
              <div className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-600">
                <dl className="space-y-1">
                  {r.utmSource && <RedMalo n="UTM source" v={r.utmSource} />}
                  {r.utmMedium && <RedMalo n="UTM medium" v={r.utmMedium} />}
                  {r.utmCampaign && <RedMalo n="Kampanja" v={r.utmCampaign} />}
                  {r.utmContent && <RedMalo n="Oglas / sadržaj" v={r.utmContent} />}
                  {r.utmTerm && <RedMalo n="Ključna riječ" v={r.utmTerm} />}
                  {r.gclid && <RedMalo n="Google Click ID" v={r.gclid} />}
                  {r.fbclid && <RedMalo n="Meta Click ID" v={r.fbclid} />}
                  {r.referrer && <RedMalo n="Referrer" v={r.referrer} />}
                  {r.landingPath && <RedMalo n="Ulazna stranica" v={r.landingPath} />}
                </dl>
              </div>
            )}
            <Red n="Privola za obradu podataka" v={r.gdprConsent ? "da" : "ne"} />
            <Red n="Privola za marketing" v={r.marketingConsent ? "da" : "ne"} />
            <Red n="Izjava roditelja" v={r.waiver ? `potpisana (${r.waiver.signedByName})` : "—"} />
            <Red n="Prijava dolaska" v={r.checkIn ? formatDatumVrijeme(r.checkIn.checkedInAt) : "—"} />
          </dl>
        </section>

        {/* Kontakt + naplata */}
        <section className="space-y-6">
          <div className="card">
            <h2 className="font-semibold text-ink-800">Kontakt</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Red n="Roditelj" v={r.parentName || "—"} />
              <Red n="E-pošta" v={r.email || "—"} />
              <Red n="Telefon" v={r.phone ?? "—"} />
              {r.family && <Red n="Obitelj u bazi" v={`${brojDjece(r.family.children.length)} u bazi`} />}
            </dl>
          </div>
          <div className="card">
            <h2 className="font-semibold text-ink-800">Naplata</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Red n={jeUpit ? "Okvirna cijena" : "Ukupno"} v={r.totalCents > 0 ? formatEur(r.totalCents) : "Po dogovoru (upišite iznos)"} />
              {/* Bez akontacije (DEPOSIT_PERCENT=0) redak samo zbunjuje. */}
              {r.depositCents > 0 && <Red n="Akontacija" v={formatEur(r.depositCents)} />}
              <Red n="Plaćeno" v={formatEur(r.paidCents)} />
              <Red n="Ostatak" v={r.totalCents > 0 ? formatEur(r.totalCents - r.paidCents) : "—"} />
            </dl>
            {racun && (
              <div className="mt-3 rounded-2xl bg-ink-50 px-4 py-3 text-xs text-ink-600">
                <p className="font-semibold text-ink-800">Račun {racun.number} ({racun.status})</p>
                <p>JIR: {racun.jir ?? "—"}</p>
                <p>ZKI: {racun.zki ?? "—"}</p>
                <p className="mt-1 text-ink-400">Račun je fiskaliziran.</p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Pozivnice — i za rezervacije dogovorene prije nego smo ih uveli */}
      {(potvrdjena || r.pozivniceDigitalne || r.pozivniceFizicke) && (
        <section className="card mt-6">
          <h2 className="font-semibold text-ink-800">💌 Pozivnice</h2>
          <p className="mt-1 text-sm text-ink-500">
            {r.pozivniceDigitalne || r.pozivniceFizicke
              ? `${[r.pozivniceDigitalne ? "digitalne" : null, r.pozivniceFizicke ? "tiskane" : null].filter(Boolean).join(" + ")} — zatražio roditelj pri rezervaciji`
              : "Roditelj nije tražio pozivnice, ali je možete poslati — pozivnica prati temu proslave."}
          </p>

          {r.pozivniceFizicke && (
            <p className="mt-3 rounded-2xl bg-sun-100 px-4 py-3 text-sm text-brand-900">
              🖐️ Tiskane pozivnice: dogovorite s roditeljem termin preuzimanja u igraonici.
            </p>
          )}

          {r.pozivniceDigitalne && !potvrdjena && (
            <p className="mt-3 rounded-2xl bg-ink-50 px-4 py-3 text-sm text-ink-600">
              Digitalna pozivnica šalje se automatski kad odobrite rezervaciju (do tada termin nije siguran).
            </p>
          )}

          {potvrdjena && (
            <>
              <ul className="mt-3 space-y-1 text-sm text-ink-600">
                <li>
                  {r.pozivnicaWhatsappAt
                    ? `✅ WhatsApp: poslana ${formatDatumVrijeme(r.pozivnicaWhatsappAt)}.`
                    : "💬 WhatsApp: još nije poslana."}
                </li>
                <li>
                  {r.pozivnicaPoslanaAt
                    ? `✅ E-pošta: poslana ${formatDatumVrijeme(r.pozivnicaPoslanaAt)}.`
                    : "📨 E-pošta: još nije poslana."}
                </li>
              </ul>
              {!predlozak && (
                <p className="mt-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
                  Nema predloška za {r.room.name}
                  {r.theme ? ` (ni za temu „${r.theme.name}" ni općeg)` : " (ni općeg)"} — pozivnica se prikazuje bez slike.
                  Predložak postavite u <Link href="/admin/paketi" className="font-semibold underline">Paketi, dodaci i teme</Link>.
                </p>
              )}
              {predlozak && !predlozak.themeId && r.theme && (
                <p className="mt-2 rounded-2xl bg-sun-100 px-4 py-3 text-sm text-brand-900">
                  Tema „{r.theme.name}" nema svoj predložak za {r.room.name}, pa pozivnica koristi opći predložak.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={vezaPozivnice} target="_blank" rel="noopener noreferrer" className="btn-secondary">
                  👀 Otvori pozivnicu
                </a>
                <PosaljiPozivnicuWhatsapp
                  slikaUrl={slikaPozivniceUrl(r.qrToken, [r.updatedAt, predlozak?.updatedAt])}
                  waVeza={wa.pozivnica}
                  poruka={porukaPozivnice(vezaPozivnice, r.childName)}
                  nazivDatoteke={`pozivnica-${r.childName?.trim().replace(/\s+/g, "-").toLowerCase() || r.code}.jpg`}
                  oznaci={oznaciWhatsappPozivnicu.bind(null, r.code)}
                />
                {r.email && (
                  <Akcija
                    action={posaljiPozivnicuAkcija.bind(null, code)}
                    label={r.pozivnicaPoslanaAt ? "📨 Pošalji ponovno e-poštom" : "📨 Pošalji e-poštom"}
                  />
                )}
              </div>
              <p className="mt-2 text-xs text-ink-400">
                Poveznica: <span className="break-all">{vezaPozivnice}</span>
              </p>
              <p className="mt-1 text-xs text-ink-400">
                WhatsApp šalje račun na kojem ste prijavljeni — za poslovni broj {hr.kontakt.whatsappPoslovni} otvorite WhatsApp Business.
              </p>
            </>
          )}
        </section>
      )}

      {/* Radnje za potvrđenu rezervaciju */}
      {potvrdjena && (
        <section className="card mt-6">
          <h2 className="font-semibold text-ink-800">Radnje</h2>
          <ul className="mt-2">
            <RadnjaRed zadnje={zadnje(["radnja-placeno"], "admin")?.createdAt ?? (r.status === "placeno" ? zadnjaUplata?.createdAt : null)}>
              <Akcija action={promijeniStatus.bind(null, code, "placeno")} label="Označi plaćeno" />
            </RadnjaRed>
            <RadnjaRed zadnje={zadnje(["radnja-zavrseno"], "admin")?.createdAt}>
              <Akcija action={promijeniStatus.bind(null, code, "zavrseno")} label="Označi završeno" />
            </RadnjaRed>
            {r.email && pregled.podsjetnik && (
              <RadnjaRed zapis={zadnje(["podsjetnik-rucno", "podsjetnik", "podsjetnik-tjedan"], "email")} pregled={pregled.podsjetnik}>
                <Akcija action={posaljiPodsjetnik.bind(null, code)} label={`📨 Pošalji podsjetnik (proslava je ${kadaJe(danaDoProslave)})`} />
              </RadnjaRed>
            )}
            {wa.podsjetnik && (
              <RadnjaRed zapis={zadnje(["podsjetnik-rucno"], "whatsapp")} pregled={{ tijelo: pregled.waPodsjetnik }}>
                <WhatsAppGumb href={wa.podsjetnik} naziv="Podsjetnik na WhatsApp" oznaci={oznaciWhatsappPoruku.bind(null, code, "podsjetnik-rucno")} />
              </RadnjaRed>
            )}
            {r.email && (
              <RadnjaRed zapis={zadnje(["zahvala"], "email")} pregled={pregled.zahvala}>
                <Akcija action={posaljiZahvalu.bind(null, code)} label="💛 Pošalji zahvalu i molbu za recenziju" />
              </RadnjaRed>
            )}
            {wa.zahvala && (
              <RadnjaRed zapis={zadnje(["zahvala"], "whatsapp")} pregled={{ tijelo: pregled.waZahvala }}>
                <WhatsAppGumb href={wa.zahvala} naziv="Zahvala na WhatsApp" oznaci={oznaciWhatsappPoruku.bind(null, code, "zahvala")} />
              </RadnjaRed>
            )}
            {wa.potvrda && (
              <RadnjaRed zapis={zadnje(["potvrda"], "whatsapp")} pregled={{ tijelo: pregled.waPotvrda }}>
                <WhatsAppGumb href={wa.potvrda} naziv="Potvrda na WhatsApp" oznaci={oznaciWhatsappPoruku.bind(null, code, "potvrda")} />
              </RadnjaRed>
            )}
            {racun && (
              <RadnjaRed zadnje={racun.issuedAt} oznaka="Račun izdan">
                <a href={`/admin/racun/${racun.id}`} target="_blank" className="btn-secondary">🧾 Ispis računa (PDF)</a>
              </RadnjaRed>
            )}
          </ul>
          <div className="mt-3">
            <form action={otkaziUzPovrat.bind(null, code)}>
              <ConfirmSubmit poruka={`Otkazati ${code} uz povrat uplaćenog iznosa?`} className="btn-secondary !text-red-600">
                Otkaži i vrati uplatu
              </ConfirmSubmit>
            </form>
          </div>
          {r.staff.length > 0 && (
            <p className="mt-4 text-sm text-ink-500">
              Dodijeljeno osoblje: {r.staff.map((s) => s.staff.name).join(", ")}
            </p>
          )}
        </section>
      )}

      {/* Uređivanje */}
      {mozeUredivati && (
        <section className="card mt-6">
          <h2 className="font-semibold text-ink-800">✏️ Uredi {jeUpit ? "upit" : "rezervaciju"}</h2>
          <p className="mt-1 text-sm text-ink-500">
            Kraj termina i cijena računaju se iz paketa; dodaci i uplate ostaju.{" "}
            {jeUpit
              ? "Nakon izmjena upit možete odmah odobriti gumbom „Spremi i odobri”."
              : "Za potvrđenu rezervaciju provjerava se je li novi termin slobodan."}
          </p>
          <div className="mt-4">
            <RezervacijaForma
              akcija={spremiIzmjene}
              code={r.code}
              jeUpit={jeUpit}
              sobe={sobe.map((s) => ({ id: s.id, name: s.name, maxChildren: s.maxChildren }))}
              paketi={paketi.map((p) => ({
                id: p.id,
                name: p.name,
                roomId: p.roomId,
                durationMin: p.durationMin,
                basePriceCents: p.basePriceCents,
                perChildCents: p.perChildCents,
                cijenaPoDogovoru: p.cijenaPoDogovoru,
                minChildren: p.minChildren,
                maxChildren: p.maxChildren,
              }))}
              teme={teme.map((t) => ({ id: t.id, name: t.name, emoji: t.emoji, roomId: t.roomId }))}
              pocetno={{
                dateISO: lokalniISO(r.date),
                slotStart: r.slotStart,
                roomId: r.roomId,
                packageId: r.packageId,
                themeId: r.themeId ?? "",
                pozivniceDigitalne: r.pozivniceDigitalne ? "on" : "",
                pozivniceFizicke: r.pozivniceFizicke ? "on" : "",
                numChildren: String(r.numChildren),
                parentName: r.parentName,
                email: r.email,
                phone: r.phone ?? "",
                childName: r.childName ?? "",
                childLastName: r.childLastName ?? "",
                childTurning: r.childTurning ? String(r.childTurning) : "",
                childBirthDate: r.childBirthDate ? r.childBirthDate.toISOString().slice(0, 10) : "",
                napomene: r.notes ?? "",
                dogovorenaCijena: r.package.cijenaPoDogovoru && r.totalCents > 0 ? (r.totalCents / 100).toFixed(2) : "",
                gdprConsent: r.gdprConsent ? "on" : "",
                marketingConsent: r.marketingConsent ? "on" : "",
                izjavaRoditelja: r.waiver ? "on" : "",
              }}
            />
          </div>
        </section>
      )}

      {/* Log poruka */}
      <section className="card mt-6">
        <h2 className="font-semibold text-ink-800">Automatske poruke ({poruke.length})</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {poruke.map((n) => (
            <li key={n.id} className="border-b border-black/5 pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-700">
                  {n.status === "greska" && <span className="mr-1">⚠️</span>}
                  {n.subject ?? n.type}
                </span>
                <span className="text-xs text-ink-400">
                  {n.recipient || "—"} · {KANALI[n.channel] ?? n.channel.toUpperCase()} · {formatDatumVrijeme(n.createdAt)} · {STATUSI_PORUKA[n.status] ?? n.status}
                </span>
              </div>
              {/* Razlog neuspjeha sadrži uputu što popraviti, pa se prikazuje. */}
              {n.status === "greska" && <p className="mt-1 text-xs text-red-700">{n.body}</p>}
            </li>
          ))}
          {poruke.length === 0 && <li className="text-ink-400">Nema poruka.</li>}
        </ul>
      </section>
    </div>
  );
}

function Akcija({ action, label, opasno }: { action: () => Promise<void>; label: string; opasno?: boolean }) {
  return (
    <form action={action}>
      <GumbSlanja className={opasno ? "btn-secondary !text-red-600" : "btn-secondary"}>{label}</GumbSlanja>
    </form>
  );
}

/**
 * Jedna radnja: gumb, kad je zadnji put izvršena i (za poruke) pregled teksta
 * točno kakav roditelj dobiva. `zapis` je zadnja poruka iz dnevnika, `zadnje`
 * samo vrijeme kad zapisa nema (npr. uplata, račun).
 */
function RadnjaRed({
  children,
  zapis,
  zadnje,
  oznaka = "Zadnji put",
  pregled,
}: {
  children: ReactNode;
  zapis?: { createdAt: Date; status: string } | null;
  zadnje?: Date | null;
  oznaka?: string;
  pregled?: { naslov?: string; tijelo: string };
}) {
  const kada = zapis?.createdAt ?? zadnje ?? null;
  const neuspjelo = zapis?.status === "greska";
  return (
    <li className="border-b border-black/5 py-3 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {children}
        <span className={`text-xs ${neuspjelo ? "text-red-700" : kada ? "text-ink-500" : "text-ink-400"}`}>
          {kada ? `${neuspjelo ? "⚠️ Nije uspjelo" : `✅ ${oznaka}`}: ${formatDatumVrijeme(kada)}` : "Još nije izvršeno"}
        </span>
      </div>
      {pregled && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-brand-600">👁 Pregled poruke</summary>
          <div className="mt-2 rounded-2xl bg-ink-50 px-4 py-3 text-ink-700">
            {pregled.naslov && <p className="mb-2 font-semibold text-ink-800">{pregled.naslov}</p>}
            <p className="whitespace-pre-line break-words">{pregled.tijelo}</p>
          </div>
        </details>
      )}
    </li>
  );
}

function Red({ n, v }: { n: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-400">{n}</dt>
      <dd className="whitespace-pre-line text-right font-medium text-ink-800">{v}</dd>
    </div>
  );
}

function RedMalo({ n, v }: { n: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-ink-400">{n}</dt>
      <dd className="break-all text-right font-mono text-[11px] text-ink-700">{v}</dd>
    </div>
  );
}


"use client";

import { IzjavaRoditelja } from "@/components/IzjavaRoditelja";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { hr, brojDjece } from "@/i18n/hr";
import { GOOGLE_ADS_CONVERSIONS } from "@/lib/ads";
import { trackMeta } from "@/lib/meta";
import { dohvatiIzvorPosjeta } from "@/lib/izvor";
import { procitajPrivolu } from "@/lib/privola";
import { formatEur, formatDatumDugi } from "@/lib/format";
import { bazna, cijenaPaketaZaDan, izracunajCijenu, jeStandardPaket, paketDrugeSobe } from "@/lib/pricing";
import { druzionicaZaDatum, jePrekoTjedna, krajTermina, lokalniISO, pocetciZaDatum, trajanjeSati } from "@/lib/slots";
import { prviOtvoreniDatum, rasponDatuma, zatvaranjeZaDatum, type Zatvaranje } from "@/lib/zatvaranja";
import { DatumPolje } from "@/components/DatumPolje";

// --- Tipovi kataloga (serijalizirano s poslužitelja) ------------------
export interface Katalog {
  rooms: { id: string; name: string; description: string; minChildren: number; maxChildren: number; color: string; mergeableWith: string[] }[];
  packages: {
    id: string; name: string; slug: string; tier: number; roomId: string | null; basePriceCents: number; perChildCents: number; baznaCijenaCents: number | null; baznaNadoplataCents: number | null;
    includedItems: string[]; minChildren: number; maxChildren: number; durationMin: number; popular: boolean; description: string;
    cijenaPoDogovoru: boolean;
  }[];
  addons: { id: string; name: string; priceCents: number; baznaCijenaCents: number | null; unit: "per_child" | "flat"; category: string; description: string }[];
  themes: { id: string; name: string; emoji: string; gradient: string; roomId: string | null }[];
  depositPercent: number;
  onlinePayments: boolean;
  zatvaranja: Zatvaranje[]; // neradni dani (od danas nadalje)
}

export interface PocetniKontakt {
  parentName: string;
  email: string;
  phone: string;
  childName: string;
  childBirthDate: string;
  marketingConsent: boolean;
}

type Paket = Katalog["packages"][number];

function danasISO() {
  return lokalniISO(new Date());
}

function dodajDan(dateISO: string, dana: number): string {
  const d = new Date(`${dateISO}T00:00:00`);
  d.setDate(d.getDate() + dana);
  return lokalniISO(d);
}

/**
 * Upit za proslavu u koracima. Kupac bira datum i početak po rasporedu (bez prikaza
 * zauzetosti), igraonicu, paket i ostale podatke te šalje upit koji administrator
 * odobrava, uređuje ili odbija.
 */
export function BookingWizard({
  katalog,
  pocetniPaketSlug,
  pocetniKontakt,
  pocetniBrojDjece,
}: {
  katalog: Katalog;
  pocetniPaketSlug?: string;
  pocetniKontakt?: PocetniKontakt;
  pocetniBrojDjece?: number;
}) {
  const router = useRouter();
  const [korak, setKorak] = useState(0);

  // Korak 1 — datum i početak po rasporedu (zadano: prvi dan s terminima od danas)
  const [datum, setDatum] = useState<string>(() => prviOtvoreniDatum(danasISO(), katalog.zatvaranja));
  const [odabraniStart, setOdabraniStart] = useState<string | null>(null);

  // Korak 2 — igraonica + paket (paket iz linka unaprijed odabire i igraonicu)
  const pocetniPaket = pocetniPaketSlug ? katalog.packages.find((p) => p.slug === pocetniPaketSlug) : undefined;
  const [roomId, setRoomId] = useState<string>(pocetniPaket?.roomId ?? "");
  const [secondRoomId, setSecondRoomId] = useState<string | null>(null);
  const [packageId, setPackageId] = useState<string>(pocetniPaket?.id ?? "");

  // Korak 3 — djeca, dodaci, tema
  const [numChildren, setNumChildren] = useState<number>(pocetniBrojDjece ?? pocetniPaket?.maxChildren ?? 8);
  // Dok roditelj sam ne promijeni broj djece, prati broj uključen u odabrani paket.
  // Broj iz poveznice (npr. „ponovi rezervaciju" u portalu) smatra se zadanim od roditelja.
  const [rucnoDjece, setRucnoDjece] = useState(pocetniBrojDjece !== undefined);
  function postaviBrojDjece(n: number) {
    setRucnoDjece(true);
    setNumChildren(n);
  }
  const [dodaci, setDodaci] = useState<Record<string, number>>({});
  const [themeId, setThemeId] = useState<string | null>(null);
  // Tema izvan ponude: roditelj je opisuje riječima, a opis ide u napomene upita.
  const [vlastitaTema, setVlastitaTema] = useState(false);
  const [temaZelja, setTemaZelja] = useState("");
  // Pozivnice (korak 3): digitalne se šalju nakon potvrde, tiskane se preuzimaju u igraonici.
  const [pozivniceDigitalne, setPozivniceDigitalne] = useState(false);
  const [pozivniceFizicke, setPozivniceFizicke] = useState(false);

  // Korak 4 — podaci (unaprijed popunjeno za prijavljenog roditelja)
  const [parentName, setParentName] = useState(pocetniKontakt?.parentName ?? "");
  const [email, setEmail] = useState(pocetniKontakt?.email ?? "");
  const [phone, setPhone] = useState(pocetniKontakt?.phone ?? "");
  const [childName, setChildName] = useState(pocetniKontakt?.childName ?? "");
  const [childBirthDate, setChildBirthDate] = useState(pocetniKontakt?.childBirthDate ?? "");
  const [napomene, setNapomene] = useState("");
  const [gdpr, setGdpr] = useState(false);
  const [marketing, setMarketing] = useState(pocetniKontakt?.marketingConsent ?? false);
  const [waiver, setWaiver] = useState(false);

  // Korak 5 — pregled i slanje upita
  const [voucherCode, setVoucherCode] = useState("");
  const [slanje, setSlanje] = useState(false);
  const [greska, setGreska] = useState<string | null>(null);
  const saljeRef = useRef(false);
  const konverzijaPoslanaRef = useRef<string | null>(null);
  const metaViewContentPaketiRef = useRef<Set<string>>(new Set());

  const paket = katalog.packages.find((p) => p.id === packageId);
  const soba = katalog.rooms.find((r) => r.id === roomId);
  const zatvaranje = zatvaranjeZaDatum(datum, katalog.zatvaranja);
  const pocetci = zatvaranje ? [] : pocetciZaDatum(datum);
  const slotEnd = odabraniStart && paket ? krajTermina(odabraniStart, paket.durationMin) : null;
  const koraci = [
    hr.booking.koraci.termin,
    hr.booking.koraci.soba,
    hr.booking.koraci.djeca,
    hr.booking.koraci.podaci,
    hr.booking.pregledKorak,
  ];

  function paketiSobe(rid: string): Paket[] {
    return katalog.packages.filter((p) => p.roomId === null || p.roomId === rid);
  }

  // Drugi dan može imati druge početke, pa promjena datuma poništava odabir.
  function promijeniDatum(novi: string) {
    setDatum(novi);
    setOdabraniStart(null);
  }

  // Za prikaz uz početak, npr. "Standard do 16:00 · Premium do 17:00"
  const trajanja = useMemo(() => {
    const poTrajanju = new Map<number, Set<string>>();
    for (const p of katalog.packages) {
      if (!poTrajanju.has(p.durationMin)) poTrajanju.set(p.durationMin, new Set());
      poTrajanju.get(p.durationMin)!.add(p.name);
    }
    return [...poTrajanju.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([durationMin, nazivi]) => ({ durationMin, nazivi: [...nazivi] }));
  }, [katalog.packages]);

  const prekoTjedna = useMemo(() => jePrekoTjedna(datum), [datum]);

  // Paket mora pripadati odabranoj igraonici, a preko tjedna (pon–čet) dopušten je samo Standard paket.
  useEffect(() => {
    if (!paket) return;
    if (roomId && paket.roomId !== null && paket.roomId !== roomId) {
      setPackageId("");
      return;
    }
    if (prekoTjedna && !jeStandardPaket(paket)) {
      const standard = katalog.packages.find((p) => (p.roomId === null || p.roomId === roomId) && jeStandardPaket(p));
      setPackageId(standard?.id ?? "");
    }
  }, [roomId, paket, prekoTjedna, katalog.packages]);

  // Teme se nude po igraonicama (npr. Frozen samo u Kids Playu).
  const temeSobe = useMemo(
    () => katalog.themes.filter((t) => t.roomId === null || t.roomId === roomId),
    [katalog.themes, roomId],
  );
  useEffect(() => {
    if (themeId && !temeSobe.some((t) => t.id === themeId)) setThemeId(null);
  }, [temeSobe, themeId]);

  // Broj djece: zadano koliko je uključeno u paket (osim ako ga je roditelj već
  // sam namjestio), bez gornjeg ograničenja po igraonici.
  useEffect(() => {
    if (!paket) return;
    setNumChildren((n) => Math.max(paket.minChildren, rucnoDjece ? n : paket.maxChildren));
  }, [paket, rucnoDjece]);

  // Meta Pixel ViewContent pri odabiru paketa (i pri učitavanju uz ?paket=), najviše jednom po paketu.
  useEffect(() => {
    if (!paket) return;
    if (metaViewContentPaketiRef.current.has(paket.id)) return;
    const igraonica =
      soba?.name ?? katalog.rooms.find((r) => r.id === paket.roomId)?.name;
    if (!igraonica) return;
    const cijenaEur = !paket.cijenaPoDogovoru
      ? Number((cijenaPaketaZaDan(paket, prekoTjedna) / 100).toFixed(2))
      : 0;
    if (
      trackMeta("ViewContent", {
        content_name: paket.name,
        content_category: igraonica,
        value: cijenaEur,
        currency: "EUR",
      })
    ) {
      metaViewContentPaketiRef.current.add(paket.id);
    }
  }, [paket, soba, prekoTjedna, katalog.rooms]);

  // Odgovarajući paket u drugoj igraonici kad korisnik spoji obje sobe (npr. Standard → Standard).
  const drugiPaket = useMemo(
    () => (paket && secondRoomId ? paketDrugeSobe(paket, secondRoomId, katalog.packages) : null),
    [paket, secondRoomId, katalog.packages],
  );
  const drugaSoba = useMemo(
    () => (secondRoomId ? katalog.rooms.find((r) => r.id === secondRoomId) ?? null : null),
    [secondRoomId, katalog.rooms],
  );

  // Okvirna cijena (mjerodavnu računa poslužitelj) — bez nadoplate za dodatnu djecu (rješava se uživo)
  const izracun = useMemo(() => {
    if (!paket) return null;
    const cijenaPaketa = cijenaPaketaZaDan(paket, prekoTjedna);
    const cijenaDrugog = drugiPaket ? cijenaPaketaZaDan(drugiPaket, prekoTjedna) : undefined;
    return izracunajCijenu({
      paket: {
        name: paket.name,
        basePriceCents: cijenaPaketa,
      },
      brojDjece: numChildren,
      dodaci: katalog.addons.map((a) => ({ id: a.id, priceCents: a.priceCents, unit: a.unit })),
      odabrani: Object.entries(dodaci).map(([id, quantity]) => ({ id, quantity })),
      spojeneSobe: !!secondRoomId,
      spajanjeSobeCents: cijenaDrugog,
      spajanjeSobeNaziv: drugiPaket && drugaSoba ? `Spajanje: ${drugaSoba.name} (${drugiPaket.name})` : undefined,
      depositPercent: katalog.depositPercent,
    });
  }, [paket, prekoTjedna, numChildren, dodaci, secondRoomId, drugiPaket, drugaSoba, katalog]);

  // Validacija po koraku
  function mozeDalje(): boolean {
    switch (korak) {
      case 0:
        return !!odabraniStart && pocetci.includes(odabraniStart);
      case 1:
        return !!soba && !!paket && (paket.roomId === null || paket.roomId === soba.id);
      case 2:
        return !!paket && numChildren >= paket.minChildren;
      case 3:
        return (
          parentName.trim().length >= 2 &&
          /\S+@\S+\.\S+/.test(email) &&
          phone.trim().length >= 6 &&
          childName.trim().length >= 2 &&
          /^\d{4}-\d{2}-\d{2}$/.test(childBirthDate) &&
          gdpr &&
          waiver
        );
      default:
        return true;
    }
  }

  async function posalji() {
    if (!odabraniStart || !paket || saljeRef.current) return;
    saljeRef.current = true;
    setSlanje(true);
    setGreska(null);
    try {
      const metaConsent = procitajPrivolu() === "prihvaceno";
      const fallbackEventId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : undefined;
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateISO: datum,
          slotStart: odabraniStart,
          roomId,
          secondRoomId,
          packageId,
          themeId,
          temaZelja: vlastitaTema ? temaZelja.trim() : "",
          pozivniceDigitalne,
          pozivniceFizicke,
          numChildren,
          dodaci: Object.entries(dodaci).filter(([, q]) => q > 0).map(([id, quantity]) => ({ id, quantity })),
          parentName,
          email,
          phone: phone || undefined,
          childName: childName || undefined,
          childBirthDate: childBirthDate || null,
          napomene: napomene || undefined,
          gdprConsent: gdpr,
          marketingConsent: marketing,
          waiverAccepted: waiver,
          voucherCode: voucherCode.trim() || null,
          metaConsent,
          metaEventId: fallbackEventId,
          izvor: dohvatiIzvorPosjeta(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGreska(data.error ?? hr.booking.greska);
        return;
      }
      const txId = typeof data.code === "string" && data.code ? data.code : undefined;
      const kljucKonverzije = txId ?? "poslano";
      if (
        konverzijaPoslanaRef.current !== kljucKonverzije &&
        !/^\/(admin|portal)(\/|$)/.test(window.location.pathname)
      ) {
        konverzijaPoslanaRef.current = kljucKonverzije;
        const cijenaEur =
          !paket.cijenaPoDogovoru && izracun && izracun.totalCents > 0
            ? Number((izracun.totalCents / 100).toFixed(2))
            : 200;
        window.gtag?.("event", "conversion", {
          send_to: GOOGLE_ADS_CONVERSIONS.bookingForm,
          value: cijenaEur,
          currency: "EUR",
          ...(txId ? { transaction_id: txId } : {}),
        });
        const eventId =
          typeof data.id === "string" && data.id
            ? data.id
            : fallbackEventId ?? crypto.randomUUID();
        trackMeta(
          "Lead",
          {
            value: cijenaEur,
            currency: "EUR",
            content_name: paket.name,
            content_category: soba?.name ?? "",
          },
          eventId,
        );
      }
      router.push(`/potvrda/${data.code}?k=${data.kljuc}`);
    } catch {
      setGreska(hr.booking.greska);
    } finally {
      saljeRef.current = false;
      setSlanje(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr,360px]">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-ink-900">{hr.booking.naslov}</h1>
        <Stepper korak={korak} koraci={koraci} />

        {greska && (
          <div className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200">
            {greska}
          </div>
        )}

        <div className="mt-6">
          {korak === 0 && (
            <KorakTermin
              datum={datum}
              setDatum={promijeniDatum}
              pocetci={pocetci}
              odabraniStart={odabraniStart}
              onOdabir={setOdabraniStart}
              trajanja={trajanja}
              zatvaranje={zatvaranje}
              zatvaranja={katalog.zatvaranja}
            />
          )}
          {korak === 1 && (
            <KorakSoba
              sobe={katalog.rooms}
              sviPaketi={katalog.packages}
              roomId={roomId}
              setRoomId={setRoomId}
              secondRoomId={secondRoomId}
              setSecondRoomId={setSecondRoomId}
              paketiSobe={paketiSobe}
              packageId={packageId}
              setPackageId={setPackageId}
              start={odabraniStart}
              prekoTjedna={prekoTjedna}
            />
          )}
          {korak === 2 && paket && (
            <KorakDjeca
              paket={paket}
              numChildren={numChildren}
              setNumChildren={postaviBrojDjece}
              addons={katalog.addons}
              dodaci={dodaci}
              setDodaci={setDodaci}
              themes={temeSobe}
              themeId={themeId}
              setThemeId={setThemeId}
              vlastitaTema={vlastitaTema}
              setVlastitaTema={setVlastitaTema}
              pozivniceDigitalne={pozivniceDigitalne}
              setPozivniceDigitalne={setPozivniceDigitalne}
              pozivniceFizicke={pozivniceFizicke}
              setPozivniceFizicke={setPozivniceFizicke}
              temaZelja={temaZelja}
              setTemaZelja={setTemaZelja}
            />
          )}
          {korak === 3 && (
            <KorakPodaci
              {...{ parentName, setParentName, email, setEmail, phone, setPhone, childName, setChildName, childBirthDate, setChildBirthDate, napomene, setNapomene, gdpr, setGdpr, marketing, setMarketing, waiver, setWaiver }}
            />
          )}
          {korak === 4 && izracun && (
            <KorakPregled izracun={izracun} poDogovoru={!!paket?.cijenaPoDogovoru} voucherCode={voucherCode} setVoucherCode={setVoucherCode} />
          )}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setKorak((k) => Math.max(0, k - 1))}
            disabled={korak === 0}
          >
            ← {hr.booking.natrag}
          </button>
          {korak < koraci.length - 1 ? (
            <button type="button" className="btn-primary" onClick={() => setKorak((k) => k + 1)} disabled={!mozeDalje()}>
              {hr.booking.nastavi} →
            </button>
          ) : (
            <button type="button" className="btn-primary" onClick={posalji} disabled={slanje}>
              {slanje ? hr.booking.obradaPotvrde : hr.booking.potvrdiRezervaciju}
            </button>
          )}
        </div>
      </div>

      {/* Sažetak (sticky) */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <Sazetak
          datum={odabraniStart ? datum : null}
          termin={odabraniStart ? (slotEnd ? `${odabraniStart} – ${slotEnd}` : odabraniStart) : null}
          soba={soba?.name}
          soba2={secondRoomId ? katalog.rooms.find((r) => r.id === secondRoomId)?.name : undefined}
          paket={paket?.name}
          numChildren={numChildren}
          tema={vlastitaTema ? temaZelja.trim() || hr.booking.vlastitaTema : katalog.themes.find((t) => t.id === themeId)?.name}
          izracun={izracun}
          poDogovoru={!!paket?.cijenaPoDogovoru}
        />
      </aside>
    </div>
  );
}

// --- Stepper ----------------------------------------------------------
function Stepper({ korak, koraci }: { korak: number; koraci: string[] }) {
  return (
    <ol className="mt-6 flex flex-wrap gap-2 text-sm">
      {koraci.map((naziv, i) => (
        <li
          key={naziv}
          className={`chip ${i === korak ? "bg-brand-500 text-white" : i < korak ? "bg-mint-500/15 text-mint-600" : "bg-ink-100 text-ink-500"}`}
        >
          <span className="font-bold">{i + 1}.</span> {naziv}
        </li>
      ))}
    </ol>
  );
}

// --- Korak 1: datum i početak ----------------------------------------
function KorakTermin({
  datum, setDatum, pocetci, odabraniStart, onOdabir, trajanja, zatvaranje, zatvaranja,
}: {
  datum: string; setDatum: (d: string) => void; pocetci: string[];
  odabraniStart: string | null; onOdabir: (start: string) => void;
  trajanja: { durationMin: number; nazivi: string[] }[];
  zatvaranje?: Zatvaranje; zatvaranja: Zatvaranje[];
}) {
  const druzionica = druzionicaZaDatum(datum);
  return (
    <div className="card">
      <label className="label" htmlFor="datum">{hr.booking.odaberiDatum}</label>
      <div className="max-w-xs">
        <DatumPolje id="datum" value={datum} min={danasISO()} onChange={(iso) => iso && setDatum(iso)} />
      </div>
      <p className="mt-2 text-sm text-ink-500">{formatDatumDugi(new Date(`${datum}T00:00:00`))}</p>
      <p className="mt-1 text-xs text-ink-400">{hr.booking.rasporedNapomena}</p>

      <h3 className="mt-6 font-semibold text-ink-800">{hr.booking.odaberiTermin}</h3>
      {zatvaranje ? (
        <div className="mt-3 rounded-2xl bg-sun-100 px-4 py-4 text-sm ring-1 ring-sun-400">
          <p className="font-semibold text-brand-900">
            🗓️ {hr.zatvoreno.naDan}: {zatvaranje.razlog} ({rasponDatuma(zatvaranje)})
          </p>
          <button
            type="button"
            className="btn-secondary mt-3 !py-2 !text-sm"
            onClick={() => setDatum(prviOtvoreniDatum(dodajDan(zatvaranje.do, 1), zatvaranja))}
          >
            {hr.zatvoreno.prviOtvoreni} →
          </button>
        </div>
      ) : pocetci.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-brand-50 px-4 py-4 text-sm">
          <p className="font-semibold text-brand-900">{hr.booking.nemaTermina}</p>
          <button
            type="button"
            className="btn-secondary mt-3 !py-2 !text-sm"
            onClick={() => setDatum(prviOtvoreniDatum(dodajDan(datum, 1), zatvaranja))}
          >
            {hr.booking.prviSlobodanDan} →
          </button>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {pocetci.map((start) => {
            const aktivan = odabraniStart === start;
            return (
              <button
                key={start}
                type="button"
                onClick={() => onOdabir(start)}
                className={`rounded-2xl border px-4 py-3 text-left transition ${
                  aktivan ? "border-brand-500 bg-brand-50 ring-2 ring-brand-300" : "border-ink-200 bg-white hover:border-brand-300"
                }`}
              >
                <span className="block font-display text-xl font-bold text-ink-900">{start}</span>
                <span className="block text-xs text-ink-500">
                  {trajanja
                    .map((tr) => `${tr.nazivi.join(" / ")} ${hr.booking.doVrijeme} ${krajTermina(start, tr.durationMin)}`)
                    .join(" · ")}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!zatvaranje && druzionica.length > 0 && (
        <p className="mt-4 text-sm text-ink-600">
          🧸 {hr.booking.druzionica}: {druzionica.map((d) => `${d.od} – ${d.do}`).join(", ")}
        </p>
      )}
    </div>
  );
}

// --- Korak 2: igraonica + paket --------------------------------------
function KorakSoba({
  sobe, sviPaketi, roomId, setRoomId, secondRoomId, setSecondRoomId, paketiSobe, packageId, setPackageId, start, prekoTjedna,
}: {
  sobe: Katalog["rooms"]; sviPaketi: Paket[]; roomId: string; setRoomId: (id: string) => void;
  secondRoomId: string | null; setSecondRoomId: (id: string | null) => void;
  paketiSobe: (roomId: string) => Paket[]; packageId: string; setPackageId: (id: string) => void;
  start: string | null; prekoTjedna: boolean;
}) {
  const odabranaSoba = sobe.find((r) => r.id === roomId);
  const mogućeSpojiti = odabranaSoba
    ? sobe.filter((r) => r.id !== roomId && odabranaSoba.mergeableWith.includes(r.id))
    : [];
  const odabraniPaket = sviPaketi.find((p) => p.id === packageId) ?? null;
  const drugaZaSpajanje = mogućeSpojiti[0] ?? null;
  const paketDruge = odabraniPaket && drugaZaSpajanje ? paketDrugeSobe(odabraniPaket, drugaZaSpajanje.id, sviPaketi) : null;
  const dostupniPaketi = odabranaSoba
    ? paketiSobe(odabranaSoba.id).filter((p) => !prekoTjedna || jeStandardPaket(p))
    : [];

  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="font-semibold text-ink-800">{hr.booking.odaberiSobu}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {sobe.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRoomId(r.id);
                if (secondRoomId === r.id) setSecondRoomId(null);
              }}
              className={`rounded-2xl border px-4 py-3 text-left transition ${roomId === r.id ? "border-brand-500 bg-brand-50 ring-2 ring-brand-300" : "border-ink-200 hover:border-brand-300"}`}
            >
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: r.color }} />
                <span className="font-semibold text-ink-800">{r.name}</span>
              </div>
              {r.description && <p className="mt-1 text-xs text-ink-500">{r.description}</p>}
            </button>
          ))}
        </div>

        {drugaZaSpajanje && (
          <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-500"
              checked={!!secondRoomId}
              onChange={(e) => setSecondRoomId(e.target.checked ? drugaZaSpajanje.id : null)}
            />
            <span>
              {hr.booking.spojiSobe}{" "}
              <span className="text-ink-500">
                {paketDruge
                  ? `(+${formatEur(cijenaPaketaZaDan(paketDruge, prekoTjedna))} · ${drugaZaSpajanje.name} ${paketDruge.name})`
                  : `(cijena odgovarajućeg paketa u igraonici ${drugaZaSpajanje.name})`}
              </span>
            </span>
          </label>
        )}
      </div>

      <div className="card">
        <h3 className="font-semibold text-ink-800">{hr.paketi.naslov}</h3>
        {prekoTjedna && (
          <p className="mt-2 rounded-2xl bg-mint-500/15 px-3.5 py-2 text-xs font-semibold text-mint-600">
            ✨ {hr.booking.samoStandardTjedan}
          </p>
        )}
        {!odabranaSoba ? (
          <p className="mt-3 text-sm text-ink-400">{hr.booking.najprijeSoba}</p>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {dostupniPaketi.map((p) => {
              const cijena = cijenaPaketaZaDan(p, prekoTjedna);
              const snizeno = !p.cijenaPoDogovoru && cijena < p.basePriceCents;
              return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPackageId(p.id)}
                className={`flex flex-col rounded-2xl border p-4 text-left transition ${packageId === p.id ? "border-brand-500 bg-brand-50 ring-2 ring-brand-300" : "border-ink-200 hover:border-brand-300"}`}
              >
                <span className="flex flex-wrap gap-1.5">
                  {p.popular && <span className="chip mb-2 w-fit bg-sun-400 text-xs font-bold text-brand-900">★ {hr.paketi.popularno}</span>}
                  {snizeno && <span className="chip mb-2 w-fit bg-mint-500/15 text-xs font-bold text-mint-600">✨ {hr.paketi.prekoTjednaCijena} -20 €</span>}
                </span>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-ink-900">{p.name}</span>
                  <span className="flex items-baseline gap-1.5">
                    {snizeno && <span className="text-xs text-ink-400 line-through">{formatEur(p.basePriceCents)}</span>}
                    <span className="font-display text-lg font-bold text-brand-600">
                      {p.cijenaPoDogovoru ? hr.paketi.poDogovoru : formatEur(cijena)}
                    </span>
                  </span>
                </span>
                {!p.cijenaPoDogovoru && (
                  <span className="text-right text-xs text-ink-400">
                    {hr.paketi.bazna}: {formatEur(snizeno ? cijena : bazna(p.basePriceCents, p.baznaCijenaCents))}
                    {p.perChildCents > 0 ? ` · ${hr.paketi.poDodatnomDjetetu}: ${formatEur(bazna(p.perChildCents, p.baznaNadoplataCents))}` : ""}
                  </span>
                )}
                <span className="mt-1 text-xs text-ink-500">
                  {trajanjeSati(p.durationMin)}{start ? ` · ${start} – ${krajTermina(start, p.durationMin)}` : ""}
                </span>
                <span className="mt-1 text-xs text-ink-500">
                  {hr.paketi.doBroj} {p.maxChildren} {hr.paketi.odDjece} · {hr.paketi.slavljenikGratis}
                  {p.perChildCents > 0 && !p.cijenaPoDogovoru ? ` · +${formatEur(p.perChildCents)} ${hr.paketi.poDodatnomDjetetu}` : ""}
                </span>
                {p.includedItems.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-ink-600">
                    {p.includedItems.map((s, i) => <li key={i}>✓ {s}</li>)}
                  </ul>
                )}
              </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// --- Korak 3: djeca + dodaci + tema ----------------------------------
function KorakDjeca({
  paket, numChildren, setNumChildren, addons, dodaci, setDodaci, themes, themeId, setThemeId,
  vlastitaTema, setVlastitaTema, temaZelja, setTemaZelja,
  pozivniceDigitalne, setPozivniceDigitalne, pozivniceFizicke, setPozivniceFizicke,
}: {
  paket: Paket; numChildren: number; setNumChildren: (n: number) => void;
  addons: Katalog["addons"]; dodaci: Record<string, number>; setDodaci: (d: Record<string, number>) => void;
  themes: Katalog["themes"]; themeId: string | null; setThemeId: (id: string | null) => void;
  vlastitaTema: boolean; setVlastitaTema: (v: boolean) => void;
  temaZelja: string; setTemaZelja: (v: string) => void;
  pozivniceDigitalne: boolean; setPozivniceDigitalne: (v: boolean) => void;
  pozivniceFizicke: boolean; setPozivniceFizicke: (v: boolean) => void;
}) {
  function toggle(id: string) {
    const kopija = { ...dodaci };
    if (kopija[id]) delete kopija[id];
    else kopija[id] = 1;
    setDodaci(kopija);
  }
  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="font-semibold text-ink-800">{hr.booking.brojDjece}</h3>
        <p className="text-sm text-ink-400">
          {paket.name}: {hr.paketi.doBroj} {paket.maxChildren} {hr.paketi.odDjece} · {hr.paketi.slavljenikGratis}
        </p>
        <p className="text-xs text-ink-400">{hr.booking.brojDjeceNapomena}</p>
        <div className="mt-3 flex items-center gap-4">
          <button type="button" className="btn-secondary !h-11 !w-11 !p-0 text-xl" onClick={() => setNumChildren(Math.max(paket.minChildren, numChildren - 1))}>−</button>
          <input
            type="number"
            min={paket.minChildren}
            value={numChildren}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (Number.isFinite(v) && v >= paket.minChildren) setNumChildren(v);
            }}
            aria-label={hr.booking.brojDjece}
            className="input !w-20 !py-2 text-center text-2xl font-bold text-ink-900"
          />
          <button type="button" className="btn-secondary !h-11 !w-11 !p-0 text-xl" onClick={() => setNumChildren(numChildren + 1)}>+</button>
          <span className="text-ink-500">{brojDjece(numChildren)}</span>
        </div>
      </div>

      {addons.length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-ink-800">{hr.booking.dodaci}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {addons.map((a) => {
              const odabran = !!dodaci[a.id];
              return (
                <label
                  key={a.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition ${odabran ? "border-brand-500 bg-brand-50" : "border-ink-200 hover:border-brand-300"}`}
                >
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-500" checked={odabran} onChange={() => toggle(a.id)} />
                  <span className="flex-1">
                    <span className="block font-medium text-ink-800">{a.name}</span>
                    <span className="text-sm text-ink-500">
                      {formatEur(a.priceCents)} {a.unit === "per_child" ? hr.paketi.poDjetetu : ""}
                    </span>
                    <span className="block text-xs text-ink-400">
                      {hr.paketi.bazna}: {formatEur(bazna(a.priceCents, a.baznaCijenaCents))}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div className="card">
        <h3 className="font-semibold text-ink-800">{hr.booking.tema}</h3>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setThemeId(null);
              setVlastitaTema(false);
            }}
            className={`chip ${themeId === null && !vlastitaTema ? "bg-brand-500 text-white" : "bg-ink-100 text-ink-600"}`}
          >
            {hr.booking.bezTeme}
          </button>
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setThemeId(t.id);
                setVlastitaTema(false);
              }}
              className={`chip ${themeId === t.id && !vlastitaTema ? "bg-brand-500 text-white" : "bg-ink-100 text-ink-600"}`}
            >
              {t.emoji} {t.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setThemeId(null);
              setVlastitaTema(true);
            }}
            className={`chip ${vlastitaTema ? "bg-brand-500 text-white" : "bg-ink-100 text-ink-600"}`}
          >
            ✏️ {hr.booking.vlastitaTema}
          </button>
        </div>

        {vlastitaTema && (
          <div className="mt-4">
            <label className="label" htmlFor="tema-zelja">{hr.booking.vlastitaTemaUpis}</label>
            <textarea
              id="tema-zelja"
              rows={3}
              maxLength={500}
              className="input"
              placeholder={hr.booking.vlastitaTemaPlaceholder}
              value={temaZelja}
              onChange={(e) => setTemaZelja(e.target.value)}
            />
            <p className="mt-1 text-xs text-ink-500">{hr.booking.vlastitaTemaNapomena}</p>
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="font-semibold text-ink-800">{hr.booking.pozivniceNaslov}</h3>
        <p className="mt-1 text-sm text-ink-500">{hr.booking.pozivniceOpis}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label
            className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition ${
              pozivniceDigitalne
                ? "border-brand-500 bg-brand-50 ring-2 ring-brand-200"
                : "border-sun-400 bg-sun-50/60 ring-1 ring-sun-300 hover:border-sun-500"
            }`}
          >
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-brand-500"
              checked={pozivniceDigitalne}
              onChange={(e) => setPozivniceDigitalne(e.target.checked)}
            />
            <span className="flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink-800">📱 {hr.booking.pozivniceDigitalne}</span>
                <span className="chip !px-2.5 !py-0.5 !text-xs bg-sun-400 font-bold text-brand-900">
                  ★ {hr.booking.pozivniceDigitalnePopularno}
                </span>
              </span>
              <span className="mt-1 block text-sm text-ink-500">{hr.booking.pozivniceDigitalneOpis}</span>
            </span>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition ${
              pozivniceFizicke ? "border-brand-500 bg-brand-50 ring-2 ring-brand-200" : "border-ink-200 hover:border-brand-300"
            }`}
          >
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-brand-500"
              checked={pozivniceFizicke}
              onChange={(e) => setPozivniceFizicke(e.target.checked)}
            />
            <span className="flex-1">
              <span className="block font-medium text-ink-800">✉️ {hr.booking.pozivniceFizicke}</span>
              <span className="mt-1 block text-sm text-ink-500">{hr.booking.pozivniceFizickeOpis}</span>
              <span className="mt-2 inline-block rounded-xl bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-700">
                {hr.booking.pozivniceFizickeNapomena}
              </span>
            </span>
          </label>
        </div>
        {/* Pozivnica se crta po temi, pa bez odabrane teme podsjećamo da je izabere. */}
        {(pozivniceDigitalne || pozivniceFizicke) && !themeId && !vlastitaTema && (
          <p className="mt-3 text-sm font-medium text-berry-600">{hr.booking.pozivniceTrebaTema}</p>
        )}
      </div>
    </div>
  );
}

// --- Korak 4: podaci --------------------------------------------------
function KorakPodaci(p: {
  parentName: string; setParentName: (v: string) => void;
  email: string; setEmail: (v: string) => void;
  phone: string; setPhone: (v: string) => void;
  childName: string; setChildName: (v: string) => void;
  childBirthDate: string; setChildBirthDate: (v: string) => void;
  napomene: string; setNapomene: (v: string) => void;
  gdpr: boolean; setGdpr: (v: boolean) => void;
  marketing: boolean; setMarketing: (v: boolean) => void;
  waiver: boolean; setWaiver: (v: boolean) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">{hr.booking.imeRoditelja} *</label>
          <input className="input" value={p.parentName} onChange={(e) => p.setParentName(e.target.value)} />
        </div>
        <div>
          <label className="label">{hr.booking.emailRoditelja} *</label>
          <input className="input" type="email" value={p.email} onChange={(e) => p.setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label">{hr.booking.telefonRoditelja} *</label>
          <input className="input" type="tel" value={p.phone} onChange={(e) => p.setPhone(e.target.value)} />
        </div>
        <div>
          <label className="label">{hr.booking.imeDjeteta} *</label>
          <input className="input" value={p.childName} onChange={(e) => p.setChildName(e.target.value)} />
        </div>
        <div>
          <label className="label">{hr.booking.datumRodjenja} *</label>
          <DatumPolje max={danasISO()} value={p.childBirthDate} onChange={p.setChildBirthDate} />
          <p className="mt-1 text-xs text-ink-400">Koristimo za podsjetnik za sljedeći rođendan (uz vašu privolu).</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label">{hr.booking.napomene}</label>
          <textarea className="input" rows={2} value={p.napomene} onChange={(e) => p.setNapomene(e.target.value)} />
        </div>
      </div>

      <div className="card space-y-3">
        <h3 className="font-semibold text-ink-800">{hr.booking.waiverNaslov}</h3>
        <p className="text-sm text-ink-500"><IzjavaRoditelja /></p>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-500" checked={p.waiver} onChange={(e) => p.setWaiver(e.target.checked)} />
          <span>{hr.booking.waiverPrihvati} *</span>
        </label>
        <div className="border-t border-black/5 pt-3" />
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-500" checked={p.gdpr} onChange={(e) => p.setGdpr(e.target.checked)} />
          <span>{hr.booking.gdprPrivola} *</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-500" checked={p.marketing} onChange={(e) => p.setMarketing(e.target.checked)} />
          <span>{hr.booking.marketingPrivola}</span>
        </label>
      </div>
    </div>
  );
}

// --- Korak 5: pregled i slanje upita ----------------------------------
function KorakPregled({
  izracun, poDogovoru, voucherCode, setVoucherCode,
}: {
  izracun: ReturnType<typeof izracunajCijenu>;
  poDogovoru: boolean;
  voucherCode: string; setVoucherCode: (v: string) => void;
}) {
  const [provjera, setProvjera] = useState(false);
  const [bon, setBon] = useState<{ ok: boolean; tekst: string } | null>(null);

  async function provjeriBon() {
    setProvjera(true);
    setBon(null);
    try {
      const res = await fetch(`/api/vouchers/check?code=${encodeURIComponent(voucherCode.trim())}`);
      const data = await res.json();
      setBon(
        data.valid
          ? { ok: true, tekst: `${hr.pokloni.stanje}: ${formatEur(data.balanceCents)}` }
          : { ok: false, tekst: data.razlog ?? hr.pokloni.bonNevazeci },
      );
    } catch {
      setBon({ ok: false, tekst: hr.pokloni.bonNevazeci });
    } finally {
      setProvjera(false);
    }
  }

  return (
    <div className="card space-y-4">
      <h3 className="font-semibold text-ink-800">{hr.booking.pregledKorak}</h3>

      <p className="rounded-2xl bg-sun-100 px-4 py-3 text-sm text-brand-900">📨 {hr.booking.upitNapomena}</p>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink-50 px-4 py-3">
        <span>
          <span className="block font-semibold text-ink-800">{hr.booking.okvirnaCijena}</span>
          <span className="text-xs text-ink-500">{poDogovoru ? hr.paketi.poDogovoruNapomena : hr.booking.zaPlatitiUzivo}</span>
        </span>
        <span className="text-xl font-extrabold text-brand-600">{poDogovoru ? hr.paketi.poDogovoru : formatEur(izracun.totalCents)}</span>
      </div>

      {/* Poklon-bon: provjera valjanosti; primjenjuje se pri potvrdi rezervacije */}
      <div className="rounded-2xl bg-brand-50 p-4">
        <p className="text-sm font-medium text-ink-700">🎁 {hr.pokloni.imatBon}</p>
        <div className="mt-2 flex gap-2">
          <input
            className="input"
            placeholder={hr.pokloni.unesiKod}
            value={voucherCode}
            onChange={(e) => { setVoucherCode(e.target.value); setBon(null); }}
          />
          <button type="button" className="btn-secondary shrink-0" onClick={provjeriBon} disabled={!voucherCode.trim() || provjera}>
            {hr.pokloni.provjeri}
          </button>
        </div>
        {bon && <p className={`mt-2 text-sm ${bon.ok ? "text-mint-600" : "text-red-600"}`}>{bon.ok ? `✅ ${hr.pokloni.bonPrimijenjen}` : ""} {bon.tekst}</p>}
        <p className="mt-2 text-xs text-ink-500">{hr.booking.bonNapomena}</p>
      </div>
    </div>
  );
}

// --- Sažetak ----------------------------------------------------------
function Sazetak({
  datum, termin, soba, soba2, paket, numChildren, tema, izracun, poDogovoru,
}: {
  datum: string | null; termin: string | null; soba?: string; soba2?: string; paket?: string;
  numChildren: number; tema?: string; izracun: ReturnType<typeof izracunajCijenu> | null; poDogovoru: boolean;
}) {
  return (
    <div className="card">
      <h3 className="font-display text-lg font-bold text-ink-900">{hr.booking.sazetak}</h3>
      <dl className="mt-4 space-y-2 text-sm">
        <Red naziv="Datum" vrijednost={datum ? formatDatumDugi(new Date(`${datum}T00:00:00`)) : "—"} />
        <Red naziv="Termin" vrijednost={termin ?? "—"} />
        <Red naziv="Igraonica" vrijednost={soba2 ? `${soba} + ${soba2}` : soba ?? "—"} />
        <Red naziv="Paket" vrijednost={paket ?? "—"} />
        <Red naziv="Broj djece" vrijednost={paket ? brojDjece(numChildren) : "—"} />
        <Red naziv="Tema" vrijednost={tema ?? "—"} />
      </dl>
      {poDogovoru && (
        <div className="mt-4 flex justify-between border-t border-black/5 pt-3 text-lg font-bold text-ink-900">
          <span>{hr.booking.okvirnaCijena}</span>
          <span className="text-brand-600">{hr.paketi.poDogovoru}</span>
        </div>
      )}
      {izracun && !poDogovoru && (
        <>
          <div className="mt-4 space-y-1 border-t border-black/5 pt-4 text-sm text-ink-600">
            {izracun.stavke.map((s, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span className="truncate">{s.naziv}</span>
                <span className="shrink-0 font-medium">{formatEur(s.iznosCents)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-between border-t border-black/5 pt-3 text-lg font-bold text-ink-900">
            <span>{hr.booking.okvirnaCijena}</span>
            <span className="text-brand-600">{formatEur(izracun.totalCents)}</span>
          </div>
          <p className="mt-1 text-sm text-ink-500">{hr.booking.zaPlatitiUzivo}</p>
        </>
      )}
    </div>
  );
}

function Red({ naziv, vrijednost }: { naziv: string; vrijednost: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-ink-400">{naziv}</dt>
      <dd className="text-right font-medium text-ink-800">{vrijednost}</dd>
    </div>
  );
}

/**
 * Motor za automatski izračun cijene. Čista funkcija — koristi se i na klijentu
 * (live ažuriranje sažetka) i na serveru (mjerodavni izračun pri rezervaciji).
 * Sav novac je u EUR-centima.
 */
// Relativni import (ne "@/") da modul radi i u testovima i u seed skripti.
import { brojDjece as brojDjeceTekst } from "../i18n/hr";

export interface PaketCijena {
  basePriceCents: number; // fiksna cijena paketa
  ukljucenoDjece?: number; // broj djece uključen u cijenu (slavljenik se ne broji)
  nadoplataPoDjetetuCents?: number; // za svako dijete iznad uključenog broja
}

export interface DodatakCijena {
  id: string;
  priceCents: number;
  unit: "per_child" | "flat";
}

export interface OdabraniDodatak {
  id: string;
  quantity: number;
}

export interface IzracunStavka {
  naziv: string;
  iznosCents: number;
}

export interface RezultatIzracuna {
  paketCents: number;
  nadoplataCents: number;
  dodaciCents: number;
  spajanjeSobeCents: number;
  totalCents: number;
  depositCents: number;
  ostatakCents: number;
  stavke: IzracunStavka[];
}

/** Doplata za spajanje druge igraonice (veće proslave). */
export const SPAJANJE_SOBE_CENTS = 5000; // 50,00 €
/** Bazna cijena spajanja igraonica (cijena na dan 10.9.2026.). */
export const BAZNA_SPAJANJE_SOBE_CENTS = 5000;
/** Popust za Standard paket preko tjedna (ponedjeljak – četvrtak): -20,00 €. */
export const POPUST_PREKO_TJEDNA_CENTS = 2000;

/** Je li paket Standard (po nazivu „Standard”). */
export function jeStandardPaket(p: { name: string }): boolean {
  return p.name.trim().toLowerCase() === "standard";
}

/**
 * Cijena paketa za zadani dan: Standard preko tjedna (pon–čet) snižen je za 20,00 €
 * (Kids Play 200 → 180 €, Kids Challenge 220 → 200 €).
 */
export function cijenaPaketaZaDan(
  p: { basePriceCents: number; tier?: number; name: string; cijenaPoDogovoru?: boolean },
  prekoTjedna: boolean,
): number {
  if (!prekoTjedna || p.cijenaPoDogovoru || !jeStandardPaket(p)) return p.basePriceCents;
  return Math.max(0, p.basePriceCents - POPUST_PREKO_TJEDNA_CENTS);
}

/**
 * Bazna cijena za prikaz (NN 132/2026): zapisana bazna ili, dok je nema,
 * trenutna cijena — prazno znači da se cijena od 10.9.2026. nije mijenjala.
 */
export function bazna(trenutnaCents: number, baznaCents: number | null | undefined): number {
  return baznaCents ?? trenutnaCents;
}

export interface IzracunInput {
  paket: PaketCijena & { name: string };
  brojDjece: number;
  dodaci: DodatakCijena[]; // katalog dostupnih dodataka
  odabrani: OdabraniDodatak[];
  spojeneSobe?: boolean;
  /** Cijena odgovarajućeg paketa druge igraonice kod spajanja soba (zadano SPAJANJE_SOBE_CENTS). */
  spajanjeSobeCents?: number;
  spajanjeSobeNaziv?: string;
  depositPercent: number; // npr. 30
}

/**
 * Pronalazi odgovarajući paket u drugoj igraonici za spajanje soba:
 * prvo po istom nazivu (Basic → Basic, Standard → Standard, Premium → Premium),
 * a tek ako naziv ne postoji, po istoj razini (`tier`).
 */
export function paketDrugeSobe<T extends { roomId: string | null; tier: number; name: string }>(
  odabrani: Pick<T, "tier" | "name">,
  secondRoomId: string | null | undefined,
  sviPaketi: T[],
): T | null {
  if (!secondRoomId) return null;
  const uDrugoj = sviPaketi.filter((p) => p.roomId === secondRoomId);
  const trazeniNaziv = odabrani.name.trim().toLowerCase();
  return (
    uDrugoj.find((p) => p.name.trim().toLowerCase() === trazeniNaziv) ??
    uDrugoj.find((p) => p.tier === odabrani.tier) ??
    null
  );
}

export function izracunajCijenu(input: IzracunInput): RezultatIzracuna {
  const { paket, brojDjece, dodaci, odabrani, spojeneSobe, depositPercent } = input;
  const stavke: IzracunStavka[] = [];

  // Cijena paketa je fiksna do uključenog broja djece.
  const paketCents = paket.basePriceCents;
  stavke.push({
    naziv: `${paket.name} (${brojDjeceTekst(brojDjece)})`,
    iznosCents: paketCents,
  });

  // Nadoplata za djecu iznad broja uključenog u paket
  const dodatnaDjeca = paket.ukljucenoDjece !== undefined ? Math.max(0, brojDjece - paket.ukljucenoDjece) : 0;
  const nadoplataCents = dodatnaDjeca * (paket.nadoplataPoDjetetuCents ?? 0);
  if (nadoplataCents > 0) {
    stavke.push({ naziv: `Nadoplata: ${brojDjeceTekst(dodatnaDjeca)} iznad paketa`, iznosCents: nadoplataCents });
  }

  // Dodaci
  let dodaciCents = 0;
  const katalog = new Map(dodaci.map((d) => [d.id, d]));
  for (const sel of odabrani) {
    const d = katalog.get(sel.id);
    if (!d || sel.quantity <= 0) continue;
    const mnozitelj = d.unit === "per_child" ? brojDjece : 1;
    const iznos = d.priceCents * mnozitelj * sel.quantity;
    dodaciCents += iznos;
    stavke.push({ naziv: nazivDodatka(d, sel.quantity, brojDjece), iznosCents: iznos });
  }

  // Spajanje soba: ako je zadana cijena odgovarajućeg paketa druge igraonice, koristi se ona.
  const spajanjeSobeCents = spojeneSobe ? (input.spajanjeSobeCents ?? SPAJANJE_SOBE_CENTS) : 0;
  if (spajanjeSobeCents > 0) {
    stavke.push({
      naziv: input.spajanjeSobeNaziv ?? "Spajanje druge igraonice",
      iznosCents: spajanjeSobeCents,
    });
  }

  const totalCents = paketCents + nadoplataCents + dodaciCents + spajanjeSobeCents;
  const depositCents = Math.round((totalCents * depositPercent) / 100);
  const ostatakCents = totalCents - depositCents;

  return { paketCents, nadoplataCents, dodaciCents, spajanjeSobeCents, totalCents, depositCents, ostatakCents, stavke };
}

function nazivDodatka(d: DodatakCijena & { id: string }, qty: number, brojDjece: number): string {
  // naziv se dohvaća izvana u UI-u; ovdje generiramo neutralan zapis za stavku računa
  const opisKol = d.unit === "per_child" ? `×${brojDjeceTekst(brojDjece)}` : qty > 1 ? `×${qty}` : "";
  return `Dodatak ${d.id} ${opisKol}`.trim();
}

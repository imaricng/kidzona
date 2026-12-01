/** Trajanje boravka u cijelim minutama (nikad negativno). */
export function minuteBoravka(od: Date, doVremena: Date): number {
  return Math.max(0, Math.floor((doVremena.getTime() - od.getTime()) / 60000));
}

/** Prvi sat dnevne igre (ujedno najmanja naplata). */
export const DNEVNA_IGRA_SAT_CENTS = 600;
/** Svakih daljnjih započetih 30 minuta nakon prvog sata. */
export const DNEVNA_IGRA_POLA_SATA_CENTS = 300;
/** Minute koje se ne naplaćuju prije sljedećeg polusata (obuvanje, plaćanje). */
export const DNEVNA_IGRA_TOLERANCIJA_MIN = 10;

/**
 * Cijena boravka: prvi sat se plaća uvijek, a zatim svakih započetih 30 min,
 * uz toleranciju — 1 h 10 min je još 6 €, 1 h 11 min je 9 €, 1 h 41 min 12 €.
 */
export function cijenaBoravka(minute: number): number {
  const visak = minute - 60 - DNEVNA_IGRA_TOLERANCIJA_MIN;
  const polusati = visak > 0 ? Math.ceil(visak / 30) : 0;
  return DNEVNA_IGRA_SAT_CENTS + polusati * DNEVNA_IGRA_POLA_SATA_CENTS;
}

/** Trajanje u obliku „2 h 05 min” (ili samo „45 min” ispod sat vremena). */
export function formatTrajanje(minute: number): string {
  const sati = Math.floor(minute / 60);
  const ostatak = minute % 60;
  if (sati === 0) return `${ostatak} min`;
  return `${sati} h ${String(ostatak).padStart(2, "0")} min`;
}

/** Ime djeteta za CRM i poruke: samo prvo ime („Mia Horvat” → „Mia”). */
export function imeZaCrm(imeIPrezime: string): string {
  return imeIPrezime.trim().split(/\s+/)[0] ?? "";
}

/** Normalizacija teksta bez dijakritika za usporedbu imena djeteta. */
export function normalizirajTekst(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

/** Normalizirani broj telefona (samo znamenke, +385/385 → 0). */
export function normalizirajTelefon(s: string): string {
  return s.replace(/\D/g, "").replace(/^385/, "0");
}

/**
 * Provjerava dolazi li dijete prvi put na dnevnu igru (nema raniji zapis
 * dnevne igre za isto ime djeteta i isti telefon roditelja).
 */
export function jePrviDolazakNaIgru(
  dijete: string,
  telefon: string,
  ranijiDolasci: { dijete: string; telefon: string; izvor: "dnevna-igra" | "crm" }[],
): boolean {
  const normIme = normalizirajTekst(dijete);
  const normTel = normalizirajTelefon(telefon);
  if (!normIme || !normTel) return true;
  return !ranijiDolasci.some(
    (p) =>
      p.izvor === "dnevna-igra" &&
      normalizirajTekst(p.dijete) === normIme &&
      normalizirajTelefon(p.telefon) === normTel,
  );
}

/** Suglasnost i pravila boravka djece na dnevnoj igri (prikazuje se samo pri prvom dolasku). */
export const SUGLASNOST_DNEVNE_IGRE = {
  obrt: "Partykidzona, obrt za usluge, vl. Marijana Ivanović",
  naslov: "SUGLASNOST I PRAVILA BORAVKA DJECE U DJEČJOJ IGRAONICI",
  uvod: "Ostavljanjem djeteta u dječjoj igraonici roditelj/skrbnik potvrđuje da je upoznat s načinom rada i uvjetima boravka djece te da prihvaća sljedeće:",
  tocke: [
    {
      naslov: "Trajanje i narav boravka:",
      tekst: "Boravak djeteta traje približno 2 do 3 sata i organiziran je kao slobodna dječja igra, druženje i korištenje sadržaja igraonice, bez neposredne prisutnosti roditelja.",
    },
    {
      naslov: "Nadzor i uloga animatora:",
      tekst: "Tijekom boravka prisutan je animator koji prati aktivnosti, brine o redu i nadzire skupinu djece. Roditelj je upoznat s time da animator ne pruža individualni nadzor jedan-na-jedan te da nije moguće u svakom trenutku spriječiti sve nepredviđene situacije koje mogu nastati tijekom dječje igre.",
    },
    {
      naslov: "Rizici slobodne igre:",
      tekst: "Roditelj je upoznat s uobičajenim rizicima slobodne dječje igre, uključujući moguće padove, sudare, udarce, ogrebotine i druge nenamjerne nezgode. Prihvaća da se takve situacije mogu dogoditi unatoč prisutnosti animatora i poduzetim razumnim mjerama opreza.",
    },
    {
      naslov: "Zdravstveno stanje djeteta:",
      tekst: "Roditelj potvrđuje da je animatora obavijestio o svim važnim zdravstvenim poteškoćama, alergijama i posebnim potrebama djeteta te da dijete ne dovodi bolesno ili sa simptomima zarazne bolesti.",
    },
    {
      naslov: "Dostupnost roditelja:",
      tekst: "Roditelj je dužan tijekom cijelog boravka djeteta biti dostupan na navedenom kontakt broju te se odazvati pozivu animatora u slučaju potrebe za ranijim preuzimanjem djeteta.",
    },
    {
      naslov: "Postupanje u slučaju nezgode:",
      tekst: "U slučaju nezgode ili ozljede animator će, ovisno o okolnostima, poduzeti razumne mjere pomoći, obavijestiti roditelja te prema potrebi pozvati hitnu medicinsku pomoć.",
    },
    {
      naslov: "Pravila ponašanja:",
      tekst: "Roditelj potvrđuje da je dijete upoznao s pravilima primjerenog ponašanja, poštivanja druge djece, animatora, igračaka i opreme. U slučaju ponašanja kojim dijete ugrožava sebe ili druge, animator može zatražiti ranije preuzimanje djeteta.",
    },
  ],
  zavrsetak: [
    "Svojim potpisom roditelj/skrbnik potvrđuje da je pročitao i razumio navedena pravila, da je upoznat s načinom rada igraonice te da prihvaća uobičajene rizike slobodne dječje igre.",
    "Ova suglasnost ne isključuje odgovornost igraonice za štetu za koju odgovara prema važećim zakonskim propisima.",
  ],
} as const;

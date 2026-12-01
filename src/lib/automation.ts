/**
 * Automatizacija vremenski okidanih poruka. Funkcija `pokreniPodsjetnike()`
 * namijenjena je jutarnjem cronu (ili ručnom pokretanju iz administracije) i
 * šalje isključivo podsjetnik 7 dana prije proslave, a `zakljuciDan()` večernjem
 * u 21 h (prebacuje završene proslave u „završeno" bez slanja dodatnih mailova).
 */
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { satUZoni } from "@/lib/format";
import { posaljiIZabiljezi } from "@/lib/notifications";
import { UKLJUCI, podaciZaPoruku } from "@/lib/reservations";
import { predlozakPodsjetnika } from "@/lib/notifications/templates";

const AKTIVNI = ["potvrdjeno", "placeno", "checkin"];

// Automatski podsjetnik roditelju: šalje se isključivo 7 dana prije proslave.
const PODSJETNICI = [{ dana: 7, tip: "podsjetnik-tjedan" }] as const;
const TIPOVI_PODSJETNIKA = ["podsjetnik", "podsjetnik-tjedan", "podsjetnik-rucno"];

export interface RezultatPodsjetnika {
  podsjetniciTjedan: number; // 7 dana prije
  podsjetnici: number; // zadržano radi kompatibilnosti (uvijek 0)
  zahvale: number; // zadržano radi kompatibilnosti (uvijek 0)
  rodjendani: number; // zadržano radi kompatibilnosti (uvijek 0)
}

function pocetakDana(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

/**
 * Je li roditelju danas već poslan neki podsjetnik (automatski ili ručno)?
 * Ponovno pokretanje automatike isti dan ne šalje duplikat, a ručni podsjetnik
 * poslan danima ranije ne blokira automatske. Neuspjelo slanje se ne broji —
 * ponovno pokretanje ga pokuša opet.
 */
async function podsjetnikDanasPoslan(reservationId: string): Promise<boolean> {
  const n = await prisma.notificationLog.count({
    where: { reservationId, type: { in: TIPOVI_PODSJETNIKA }, status: { not: "greska" }, createdAt: { gte: pocetakDana(0) } },
  });
  return n > 0;
}

/** Bodovi lojalnosti obitelji za završenu proslavu (dodjeljuju se jednom, pri prelasku u „završeno"). */
export async function dodijeliBodoveLojalnosti(familyId: string | null): Promise<void> {
  if (!familyId) return;
  await prisma.loyaltyAccount.upsert({
    where: { familyId },
    update: { points: { increment: env.loyaltyPointsPerParty } },
    create: { familyId, points: env.loyaltyPointsPerParty },
  });
}

/**
 * Zaključuje proslave zadanog dana (0 = danas, -1 = jučer): aktivne prelaze u
 * „završeno" (uz bodove lojalnosti), bez slanja dodatnog e-maila zahvale.
 */
async function zakljuciProslave(offset: number): Promise<number> {
  const proslave = await prisma.reservation.findMany({
    where: { date: { gte: pocetakDana(offset), lt: pocetakDana(offset + 1) }, status: { in: AKTIVNI } },
    select: { id: true, familyId: true },
  });
  for (const r of proslave) {
    await prisma.reservation.update({ where: { id: r.id }, data: { status: "zavrseno" } });
    await dodijeliBodoveLojalnosti(r.familyId);
  }
  return 0;
}

// Od kojeg sata (po hrvatskom vremenu) se smije zaključiti radni dan.
const KRAJ_RADNOG_DANA = 21;

/**
 * Kraj radnog dana: današnje proslave prelaze u „završeno". Cron se pokreće u
 * dva UTC termina (zimsko i ljetno vrijeme), a raniji poziv prije 21 h ne radi ništa.
 */
export async function zakljuciDan(sada: Date = new Date()): Promise<{ zakljuceno: boolean; zahvale: number }> {
  if (satUZoni(sada) < KRAJ_RADNOG_DANA) return { zakljuceno: false, zahvale: 0 };
  return { zakljuceno: true, zahvale: await zakljuciProslave(0) };
}

export async function pokreniPodsjetnike(): Promise<RezultatPodsjetnika> {
  const rezultat: RezultatPodsjetnika = { podsjetniciTjedan: 0, podsjetnici: 0, zahvale: 0, rodjendani: 0 };

  // --- 1) Podsjetnik isključivo 7 dana prije proslave ----------------
  for (const { dana, tip } of PODSJETNICI) {
    const proslave = await prisma.reservation.findMany({
      where: { date: { gte: pocetakDana(dana), lt: pocetakDana(dana + 1) }, status: { in: AKTIVNI } },
      include: UKLJUCI,
    });
    for (const r of proslave) {
      // Ručno unesena rezervacija može još biti bez e-pošte — tad nema kome poslati.
      if (!r.email) continue;
      if (await podsjetnikDanasPoslan(r.id)) continue;
      const p = predlozakPodsjetnika(podaciZaPoruku(r), dana);
      await posaljiIZabiljezi({ tip, kanal: "email", primatelj: r.email, naslov: p.naslov, tijelo: p.tijelo, reservationId: r.id });
      rezultat.podsjetniciTjedan++;
    }
  }

  // --- 2) Zaključi jučerašnje proslave ako večernji cron nije prošao (bez e-maila) ---
  await zakljuciProslave(-1);

  return rezultat;
}

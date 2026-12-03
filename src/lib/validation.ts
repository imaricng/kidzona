import { z } from "zod";

/** Zod sheme za validaciju ulaza na API-ju i u administraciji (server je mjerodavan). */

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const VRIJEME = /^\d{2}:\d{2}$/;

const izvorPolje = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const izvorSchema = z.object({
  utmSource: izvorPolje(200),
  utmMedium: izvorPolje(200),
  utmCampaign: izvorPolje(200),
  utmContent: izvorPolje(200),
  utmTerm: izvorPolje(200),
  gclid: izvorPolje(250),
  fbclid: izvorPolje(250),
  referrer: izvorPolje(500),
  landingPath: izvorPolje(200),
});

/** Upit za proslavu s weba. */
export const bookingSchema = z.object({
  dateISO: z.string().regex(DATUM, "Neispravan datum"),
  slotStart: z.string().regex(VRIJEME),
  slotEnd: z.string().regex(VRIJEME).optional(), // kraj računa server iz paketa
  roomId: z.string().min(1),
  secondRoomId: z.string().min(1).nullable().optional(),
  packageId: z.string().min(1),
  themeId: z.string().min(1).nullable().optional(),
  numChildren: z.number().int().min(1),
  numAdults: z.number().int().min(0).max(60).default(0),
  // Pozivnice (korak 3): digitalne se šalju nakon potvrde, tiskane se preuzimaju u igraonici.
  pozivniceDigitalne: z.boolean().default(false),
  pozivniceFizicke: z.boolean().default(false),
  dodaci: z
    .array(z.object({ id: z.string().min(1), quantity: z.number().int().min(0).max(50) }))
    .default([]),
  // `required_error` je nužan: bez njega polje koje uopće nije poslano vrati
  // Zodovu zadanu poruku "Required", pa kupac ne zna što nedostaje.
  parentName: z.string({ required_error: "Unesite ime i prezime roditelja" }).min(2, "Unesite ime i prezime"),
  email: z.string({ required_error: "Unesite adresu e-pošte" }).email("Neispravna adresa e-pošte"),
  phone: z.string({ required_error: "Unesite broj telefona" }).min(6, "Unesite broj telefona"),
  childName: z.string({ required_error: "Unesite ime djeteta" }).min(2, "Unesite ime djeteta"),
  childBirthDate: z
    .string({ required_error: "Unesite datum rođenja djeteta" })
    .regex(DATUM, "Unesite datum rođenja djeteta"),
  napomene: z.string().optional(),
  gdprConsent: z.literal(true, { errorMap: () => ({ message: "Privola za obradu podataka je obvezna." }) }),
  marketingConsent: z.boolean().default(false),
  waiverAccepted: z.literal(true, { errorMap: () => ({ message: "Potrebno je prihvatiti izjavu roditelja." }) }),
  voucherCode: z.string().max(40).nullable().optional(),
  // Meta Pixel / CAPI: privola za kolačiće i opcijski event_id za deduplikaciju.
  metaConsent: z.boolean().optional(),
  metaEventId: z.string().max(128).optional(),
  // Izvor posjeta (UTM parametri, gclid, fbclid, referrer, ulazna stranica).
  izvor: izvorSchema.nullable().optional(),
});

export type BookingInput = z.infer<typeof bookingSchema>;

/** Ručni unos i izmjena rezervacije u administraciji (vrijednosti iz obrasca). */
export const adminRezervacijaSchema = z
  .object({
    dateISO: z.string().regex(DATUM, "Unesite datum proslave."),
    slotStart: z.string().regex(VRIJEME, "Unesite početak proslave."),
    roomId: z.string().min(1, "Odaberite igraonicu."),
    packageId: z.string().min(1, "Odaberite paket."),
    themeId: z
      .string()
      .optional()
      .transform((v) => v || null),
    // Tema izvan ponude: opis se zapisuje u napomene rezervacije.
    temaZelja: z.string().trim().max(500, "Opis teme može imati najviše 500 znakova.").default(""),
    // Pozivnice (kvačice u obrascu; nepostavljeno = nije označeno).
    pozivniceDigitalne: z.coerce.boolean().default(false),
    pozivniceFizicke: z.coerce.boolean().default(false),
    numChildren: z.coerce.number().int().min(1, "Unesite broj djece."),
    numAdults: z.coerce.number().int().min(0, "Broj odraslih ne može biti negativan.").default(0),
    // Osobni podaci smiju biti prazni: termin se zauzme odmah, a podaci se
    // dopunjuju kad se doznaju (vidi `nepotpuno.ts`). Upisano mora biti ispravno.
    parentName: z.string().trim().default(""),
    email: z
      .string()
      .trim()
      .default("")
      .refine((v) => v === "" || z.string().email().safeParse(v).success, "Neispravna adresa e-pošte."),
    phone: z.string().trim().default(""),
    childName: z.string().trim().default(""),
    // Prezime i broj godina koriste se na pozivnici (oboje neobvezno).
    childLastName: z.string().trim().default(""),
    childTurning: z
      .string()
      .trim()
      .default("")
      .refine((v) => v === "" || /^\d{1,2}$/.test(v), "Broj godina mora biti cijeli broj, npr. 5."),
    childBirthDate: z
      .string()
      .default("")
      .refine((v) => v === "" || DATUM.test(v), "Neispravan datum rođenja."),
    napomene: z.string().trim().default(""),
    // Privole koje je roditelj dao usmeno ili pismeno (isto što na webu označi sam).
    gdprConsent: z.coerce.boolean().default(false),
    marketingConsent: z.coerce.boolean().default(false),
    izjavaRoditelja: z.coerce.boolean().default(false),
    // Samo za pakete s cijenom po dogovoru; prazno = iznos još nije dogovoren.
    dogovorenaCijena: z
      .string()
      .trim()
      .default("")
      .refine((v) => v === "" || /^\d+([.,]\d{1,2})?$/.test(v), "Dogovorena cijena mora biti iznos u eurima, npr. 450 ili 450,50."),
  });

export type AdminRezervacijaInput = z.infer<typeof adminRezervacijaSchema>;

export const voucherPurchaseSchema = z.object({
  iznosCents: z.number().int().min(1000).max(100000), // 10–1000 €
  purchaserName: z.string().min(2),
  purchaserEmail: z.string().email(),
  recipientName: z.string().optional(),
  message: z.string().max(300).optional(),
});

export type VoucherPurchaseInput = z.infer<typeof voucherPurchaseSchema>;

export const registracijaSchema = z.object({
  parentName: z.string().min(2, "Unesite ime i prezime"),
  email: z.string().email("Neispravna adresa e-pošte"),
  password: z.string().min(6, "Lozinka mora imati barem 6 znakova"),
  phone: z.string().optional(),
  marketingConsent: z.boolean().default(false),
  djeca: z
    .array(
      z.object({
        firstName: z.string().min(1),
        birthDate: z.string().regex(DATUM),
        allergies: z.string().optional(),
      }),
    )
    .default([]),
});

export type RegistracijaSchemaInput = z.infer<typeof registracijaSchema>;

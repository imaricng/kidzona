/**
 * Bilježenje i prepoznavanje izvora web upita (UTM parametri, gclid, fbclid, referrer).
 *
 * Na klijentu se podaci o prvom dolasku spremaju u `sessionStorage` (bez kolačića
 * trećih strana) kako bi se sačuvali dok posjetitelj prelazi s početne stranice
 * na `/rezervacija`. Ako u istoj sesiji klikne na oglas s novim UTM/gclid/fbclid
 * parametrima, svježi podaci oglasa imaju prednost.
 */

export interface IzvorPodaci {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  referrer?: string | null;
  landingPath?: string | null;
}

export interface IzvorRezervacije extends IzvorPodaci {
  source?: string | null;
}

export type IzvorTon = "ads" | "meta" | "organic" | "social" | "direct" | "admin" | "ostalo";

export interface OznakaIzvora {
  kanal: string;
  detalj?: string;
  ton: IzvorTon;
}

const KLJUC = "kz_izvor_posjeta";

function ocisti(v: string | null | undefined, max = 200): string | null {
  if (!v) return null;
  const t = v.trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max) : t;
}

function vanjskiReferrer(referrer: string, trenutniHost: string): string | null {
  const r = ocisti(referrer, 500);
  if (!r) return null;
  try {
    const u = new URL(r);
    if (u.hostname.replace(/^www\./, "") === trenutniHost.replace(/^www\./, "")) {
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

function imaKampanjskeParametre(p: IzvorPodaci): boolean {
  return Boolean(p.utmSource || p.utmMedium || p.utmCampaign || p.gclid || p.fbclid);
}

/** Čita parametre iz trenutnog URL-a i `document.referrer` (samo u pregledniku). */
function procitajIzTrenutneStranice(): IzvorPodaci | null {
  if (typeof window === "undefined") return null;
  const pathname = window.location.pathname;
  if (/^\/(admin|portal)(\/|$)/.test(pathname)) return null;

  const qs = new URLSearchParams(window.location.search);
  const gclid =
    ocisti(qs.get("gclid")) ??
    ocisti(qs.get("gbraid")) ??
    ocisti(qs.get("wbraid"));

  return {
    utmSource: ocisti(qs.get("utm_source")),
    utmMedium: ocisti(qs.get("utm_medium")),
    utmCampaign: ocisti(qs.get("utm_campaign")),
    utmContent: ocisti(qs.get("utm_content")),
    utmTerm: ocisti(qs.get("utm_term")),
    gclid,
    fbclid: ocisti(qs.get("fbclid")),
    referrer: vanjskiReferrer(document.referrer, window.location.hostname),
    landingPath: ocisti(pathname, 200),
  };
}

/**
 * Bilježi izvor posjeta u `sessionStorage`.
 * Poziva se pri učitavanju javnih stranica (iz `<IzvorTracker />`).
 */
export function zabiljeziIzvorPosjeta(): void {
  const trenutno = procitajIzTrenutneStranice();
  if (!trenutno) return;

  try {
    const raw = sessionStorage.getItem(KLJUC);
    if (!raw) {
      sessionStorage.setItem(KLJUC, JSON.stringify(trenutno));
      return;
    }
    const postojece = JSON.parse(raw) as IzvorPodaci;
    // Ako je posjetitelj u istoj sesiji stigao preko novog oglasa, spremi novi izvor.
    if (imaKampanjskeParametre(trenutno)) {
      sessionStorage.setItem(
        KLJUC,
        JSON.stringify({
          ...trenutno,
          referrer: trenutno.referrer ?? postojece.referrer ?? null,
        }),
      );
    } else if (!postojece.referrer && trenutno.referrer) {
      sessionStorage.setItem(KLJUC, JSON.stringify({ ...postojece, referrer: trenutno.referrer }));
    }
  } catch {
    // Privatni prozor ili blokiran sessionStorage — zanemari.
  }
}

/**
 * Dohvaća zabilježeni izvor posjeta za slanje uz upit na `/api/booking`.
 */
export function dohvatiIzvorPosjeta(): IzvorPodaci | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KLJUC);
    if (raw) {
      const spremljeno = JSON.parse(raw) as IzvorPodaci;
      const trenutno = procitajIzTrenutneStranice();
      if (trenutno && imaKampanjskeParametre(trenutno)) {
        return { ...trenutno, referrer: trenutno.referrer ?? spremljeno.referrer ?? null };
      }
      return spremljeno;
    }
  } catch {
    // Zanemari i probaj pročitati iz trenutnog URL-a.
  }
  return procitajIzTrenutneStranice();
}

function domenaReferrera(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    return new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return referrer.toLowerCase();
  }
}

/**
 * Pretvara sirove podatke o izvoru rezervacije u čitljivu oznaku za Admin sučelje i e-poštu.
 */
export function oznakaIzvora(r: IzvorRezervacije): OznakaIzvora {
  if (r.source === "admin") {
    return { kanal: "Ručni unos", ton: "admin" };
  }

  const src = r.utmSource?.trim().toLowerCase() ?? "";
  const med = r.utmMedium?.trim().toLowerCase() ?? "";
  const kampanja = r.utmCampaign?.trim() || undefined;
  const sadrzaj = r.utmContent?.trim() || undefined;
  const pojam = r.utmTerm?.trim() || undefined;

  const jePlaceniMedium = /(cpc|ppc|paid|ads|ad|cpm|sponsored)/.test(med);
  const jeMetaIzvor = /(^|\b)(meta|fb|facebook|ig|instagram)(\b|$)/.test(src);
  const jeGoogleIzvor = src === "google" || src === "adwords" || src === "google_ads";

  // 1. Google Ads (gclid ili Google paid UTM)
  if (r.gclid || (jeGoogleIzvor && jePlaceniMedium) || src === "adwords" || src === "google_ads") {
    return { kanal: "Google Ads", detalj: kampanja ?? pojam, ton: "ads" };
  }

  // 2. Meta oglasi (fbclid ili Meta paid UTM)
  if (r.fbclid || (jeMetaIzvor && jePlaceniMedium)) {
    return { kanal: "Meta oglas", detalj: kampanja ?? sadrzaj, ton: "meta" };
  }

  // 3. Ostali UTM izvori
  if (src) {
    if (jeMetaIzvor) {
      const naziv = src.includes("ig") || src.includes("insta") ? "Instagram" : "Facebook";
      return { kanal: naziv, detalj: kampanja, ton: "social" };
    }
    if (jeGoogleIzvor) {
      return { kanal: "Google", detalj: kampanja ?? med ?? undefined, ton: "organic" };
    }
    const detalj = [med || null, kampanja || null].filter(Boolean).join(" / ") || undefined;
    return { kanal: r.utmSource!.trim(), detalj, ton: "ostalo" };
  }

  // 4. Referrer (organski promet ili društvene mreže bez UTM-a)
  const host = domenaReferrera(r.referrer);
  if (host) {
    if (host === "google.com" || host.startsWith("google.") || host.includes(".google.")) {
      return { kanal: "Google (organski)", ton: "organic" };
    }
    if (host.includes("bing.com") || host.includes("duckduckgo.com") || host.includes("yahoo.com")) {
      return { kanal: "Tražilica (organski)", detalj: host, ton: "organic" };
    }
    if (host.includes("instagram.com")) {
      return { kanal: "Instagram", ton: "social" };
    }
    if (host.includes("facebook.com") || host.includes("fb.com") || host.includes("messenger.com")) {
      return { kanal: "Facebook", ton: "social" };
    }
    if (host.includes("tiktok.com")) {
      return { kanal: "TikTok", ton: "social" };
    }
    return { kanal: host, ton: "ostalo" };
  }

  // 5. Bez parametara i bez referrera
  if (r.landingPath) {
    return { kanal: "Direktno", ton: "direct" };
  }

  if (r.source === "web") {
    return { kanal: "Web upit", ton: "ostalo" };
  }

  return { kanal: r.source ?? "—", ton: "ostalo" };
}

/** Kratki tekstualni opis izvora za e-poštu i tooltip. */
export function opisIzvoraTekst(r: IzvorRezervacije): string {
  const o = oznakaIzvora(r);
  return o.detalj ? `${o.kanal} (${o.detalj})` : o.kanal;
}

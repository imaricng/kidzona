"use client";

import { useState } from "react";
import { SectionNaslov } from "@/components/SectionNaslov";
import type { GoogleRecenzija, GoogleRecenzijePodaci } from "@/lib/google-reviews";
import type { Rjecnik } from "@/i18n/hr";

type RecenzijeTekst = Rjecnik["recenzije"];

/** Službeni četverobojni Google „G" znak. */
function GoogleLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.3a7.18 7.18 0 0 1 0-4.6V6.61H1.27a12 12 0 0 0 0 10.78l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.74c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

/** Zvjezdice ocjene (1–5). */
function Zvjezdice({ ocjena, className = "h-4 w-4" }: { ocjena: number; className?: string }) {
  const pune = Math.round(ocjena);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${ocjena.toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg
          key={n}
          viewBox="0 0 20 20"
          aria-hidden
          className={`${className} ${n <= pune ? "text-sun-400" : "text-ink-200"}`}
          fill="currentColor"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.957a1 1 0 0 0 .95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.368 2.447a1 1 0 0 0-.364 1.118l1.287 3.957c.3.921-.755 1.688-1.54 1.118l-3.368-2.447a1 1 0 0 0-1.175 0l-3.368 2.447c-.784.57-1.838-.197-1.539-1.118l1.287-3.957a1 1 0 0 0-.364-1.118L2.063 9.384c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 0 0 .95-.69l1.286-3.957Z" />
        </svg>
      ))}
    </span>
  );
}

function oblikBrojaRecenzija(broj: number, t: RecenzijeTekst): string {
  // U hrvatskom: 1 recenzija / 2-4 recenzije / 5+ recenzija; pojednostavljeno jednina vs množina.
  return broj === 1 ? t.recenzijaJednina : t.recenzijaMnozina;
}

/**
 * Kompaktan Google badge za Hero sekciju — uklapa se u postojeće chip oznake
 * bez povećanja visine Hero sekcije na mobitelu i desktopu.
 */
export function GoogleOcjenaBadge({ podaci, t }: { podaci: GoogleRecenzijePodaci; t: RecenzijeTekst }) {
  return (
    <a
      href="#recenzije"
      className="chip bg-white/15 font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25"
      aria-label={`${t.googleOcjena}: ${podaci.ocjena.toFixed(1)} (${podaci.brojRecenzija})`}
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
        <GoogleLogo className="h-3.5 w-3.5" />
      </span>
      <Zvjezdice ocjena={podaci.ocjena} className="h-3.5 w-3.5" />
      <span>{podaci.ocjena.toFixed(1)}</span>
      <span className="text-white/80">({podaci.brojRecenzija})</span>
    </a>
  );
}

function Avatar({ autor, slikaUrl }: { autor: string; slikaUrl: string | null }) {
  const [greska, setGreska] = useState(false);
  const inicijal = (autor.trim()[0] || "G").toUpperCase();

  if (slikaUrl && !greska) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={slikaUrl}
        alt={autor}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setGreska(true)}
        className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-brand-100"
      />
    );
  }

  return (
    <span
      aria-hidden
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 font-display text-sm font-bold text-brand-700"
    >
      {inicijal}
    </span>
  );
}

function RecenzijaKartica({ recenzija, t }: { recenzija: GoogleRecenzija; t: RecenzijeTekst }) {
  const [prosireno, setProsireno] = useState(false);
  const dugacak = recenzija.tekst.length > 170;

  return (
    <article className="card flex w-[84vw] max-w-[330px] shrink-0 snap-center flex-col justify-between gap-4 md:w-[calc(50%-0.75rem)] md:max-w-none lg:w-[calc(33.333%-1rem)]">
      <div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar autor={recenzija.autor} slikaUrl={recenzija.slikaUrl} />
            <div className="min-w-0">
              {recenzija.autorUrl ? (
                <a
                  href={recenzija.autorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate font-display text-base font-bold text-brand-900 hover:text-brand-600"
                >
                  {recenzija.autor}
                </a>
              ) : (
                <p className="truncate font-display text-base font-bold text-brand-900">{recenzija.autor}</p>
              )}
              {recenzija.relativnoVrijeme && (
                <p className="text-xs text-ink-400">{recenzija.relativnoVrijeme}</p>
              )}
            </div>
          </div>
          <GoogleLogo className="h-4 w-4 shrink-0 opacity-80" />
        </div>

        <div className="mt-3">
          <Zvjezdice ocjena={recenzija.ocjena} className="h-4 w-4" />
        </div>

        <p className={`mt-3 text-sm leading-relaxed text-ink-700 ${!prosireno && dugacak ? "line-clamp-4" : ""}`}>
          {recenzija.tekst}
        </p>
      </div>

      {dugacak && (
        <button
          type="button"
          onClick={() => setProsireno((v) => !v)}
          className="self-start text-xs font-bold text-brand-600 hover:underline"
        >
          {prosireno ? t.manje : t.procitajVise}
        </button>
      )}
    </article>
  );
}

/**
 * Sekcija Google recenzija:
 * - Desktop: 3-kolonski grid u istom `.card` stilu kao ostatak stranice
 * - Mobile: horizontalni snap-scroll karusel (ne razvlači visinu stranice)
 */
export function GoogleRecenzijeSekcija({ podaci, t }: { podaci: GoogleRecenzijePodaci; t: RecenzijeTekst }) {
  return (
    <section id="recenzije" className="section py-16">
      <SectionNaslov naslov={t.naslov} podnaslov={t.podnaslov} />

      {/* Sažetak ocjene + CTA gumb za ostavljanje recenzije */}
      <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-3xl bg-white p-5 shadow-soft ring-1 ring-brand-100 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-paper ring-1 ring-brand-100">
            <GoogleLogo className="h-7 w-7" />
          </span>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-3xl font-bold leading-none text-brand-900">
                {podaci.ocjena.toFixed(1)}
              </span>
              <Zvjezdice ocjena={podaci.ocjena} className="h-5 w-5" />
            </div>
            <p className="mt-1 text-sm text-ink-500">
              {t.naTemelju} <strong className="text-ink-800">{podaci.brojRecenzija}</strong>{" "}
              {oblikBrojaRecenzija(podaci.brojRecenzija, t)} ·{" "}
              <a
                href={podaci.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-600 hover:underline"
              >
                {t.pogledajSve} →
              </a>
            </p>
          </div>
        </div>

        <a
          href={podaci.ostaviRecenzijuUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary w-full text-sm sm:w-auto"
        >
          {t.ostaviRecenziju}
        </a>
      </div>

      {/* Kartice recenzija: horizontalni snap karusel na mobitelu, uredan grid na desktopu */}
      {podaci.recenzije.length > 0 && (
        <>
          <div className="-mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:justify-center md:gap-6 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
            {podaci.recenzije.map((r) => (
              <RecenzijaKartica key={r.id} recenzija={r} t={t} />
            ))}
          </div>
          {podaci.recenzije.length > 1 && (
            <p className="mt-2 text-center text-xs font-medium text-ink-400 md:hidden">
              ← {t.prevuciHint} →
            </p>
          )}
        </>
      )}
    </section>
  );
}

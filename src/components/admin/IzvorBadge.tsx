import { oznakaIzvora, type IzvorRezervacije, type IzvorTon } from "@/lib/izvor";

const STILOVI: Record<IzvorTon, string> = {
  ads: "bg-sky-50 text-sky-800 ring-sky-200",
  meta: "bg-brand-50 text-brand-800 ring-brand-200",
  organic: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  social: "bg-pink-50 text-pink-800 ring-pink-200",
  direct: "bg-ink-50 text-ink-700 ring-ink-200",
  admin: "bg-ink-50 text-ink-500 ring-ink-200",
  ostalo: "bg-ink-50 text-ink-600 ring-ink-200",
};

/**
 * Kompaktna oznaka izvora upita (Google Ads, Meta oglas, Google organski, Direktno…).
 */
export function IzvorBadge({
  izvor,
  prikaziDetalj = false,
}: {
  izvor: IzvorRezervacije;
  prikaziDetalj?: boolean;
}) {
  const { kanal, detalj, ton } = oznakaIzvora(izvor);
  const naslov = detalj ? `${kanal} — ${detalj}` : kanal;

  return (
    <span
      title={naslov}
      className={`inline-flex max-w-[200px] items-center gap-1 truncate rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STILOVI[ton]}`}
    >
      <span className="truncate">{kanal}</span>
      {prikaziDetalj && detalj && (
        <span className="truncate font-normal opacity-80">· {detalj}</span>
      )}
    </span>
  );
}

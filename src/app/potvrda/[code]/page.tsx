import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { hr, brojDjece } from "@/i18n/hr";
import { formatDatumDugi, formatEur } from "@/lib/format";
import { STATUSI_ZAUZIMAJU_TERMIN } from "@/lib/statusi";
import { PrintButton } from "@/components/PrintButton";
import { GoogleAdsConversion } from "@/components/GoogleAdsConversion";

export const dynamic = "force-dynamic";
export const metadata = { title: hr.booking.koraci.potvrda };

export default async function PotvrdaPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const { code } = await params;
  const { k } = await searchParams;
  const r = await prisma.reservation.findUnique({
    where: { code },
    include: {
      room: true,
      secondRoom: true,
      package: true,
      theme: true,
      addOns: { include: { addOn: true } },
      invoices: true,
    },
  });
  // Kodovi idu redom, pa se potvrda (osobni podaci) otvara samo uz tajni ključ iz poveznice.
  if (!r || k !== r.qrToken) notFound();

  const potvrdjena = STATUSI_ZAUZIMAJU_TERMIN.includes(r.status);
  // QR kod (prijava dolaska na ulazu) postoji tek za potvrđenu rezervaciju.
  const qrDataUrl = potvrdjena ? await QRCode.toDataURL(`${env.appUrl}/checkin/${r.qrToken}`, { width: 240, margin: 1 }) : null;
  const racun = r.invoices[0];

  const zaglavlje =
    r.status === "upit"
      ? { ikona: "📨", naslov: hr.booking.upitNaslov, tekst: hr.booking.upitTekst }
      : r.status === "odbijeno"
        ? { ikona: "😔", naslov: hr.booking.odbijenoNaslov, tekst: hr.booking.odbijenoTekst }
        : r.status === "otkazano"
          ? { ikona: "🗓️", naslov: hr.booking.otkazanoNaslov, tekst: "" }
          : { ikona: "🎉", naslov: hr.booking.potvrdaNaslov, tekst: hr.booking.potvrdaTekst };

  return (
    <div className="min-h-screen bg-paper py-10">
      {(potvrdjena || r.status === "upit") && env.googleAdsId && env.googleAdsConversionLabel && (
        <GoogleAdsConversion
          sendTo={`${env.googleAdsId}/${env.googleAdsConversionLabel}`}
          value={r.totalCents > 0 ? Number((r.totalCents / 100).toFixed(2)) : 1.0}
          currency="EUR"
          transactionId={r.code}
        />
      )}
      <div className="mx-auto max-w-2xl px-4">
        <div className="card text-center">
          <div className="text-6xl" aria-hidden>{zaglavlje.ikona}</div>
          <h1 className="mt-3 font-display text-3xl font-extrabold text-ink-900">{zaglavlje.naslov}</h1>
          {zaglavlje.tekst && <p className="mt-2 text-ink-500">{zaglavlje.tekst}</p>}

          {qrDataUrl && (
            <div className="mt-6 inline-flex flex-col items-center rounded-3xl bg-brand-50 p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="QR kod za prijavu" width={200} height={200} className="rounded-xl bg-white p-2" />
              <p className="mt-2 text-xs text-ink-500">{hr.booking.qrUputa}</p>
            </div>
          )}

          <div className="mt-6 rounded-2xl bg-brand-50 px-4 py-3">
            <p className="text-sm text-ink-500">{potvrdjena ? hr.booking.vasKod : hr.booking.brojUpita}</p>
            <p className="font-display text-2xl font-extrabold tracking-wider text-brand-600">{r.code}</p>
          </div>

          {!potvrdjena && (
            <p className="mt-4 text-sm text-ink-500">
              {hr.kontakt.telefon} ·{" "}
              <a href={`https://wa.me/${hr.kontakt.whatsapp}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-mint-600 hover:underline">
                WhatsApp
              </a>{" "}
              · {hr.kontakt.email}
            </p>
          )}
        </div>

        <div className="card mt-6">
          <h2 className="font-semibold text-ink-800">Detalji proslave</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <Red naziv="Datum" v={formatDatumDugi(r.date)} />
            <Red naziv="Termin" v={`${r.slotStart} – ${r.slotEnd}`} />
            <Red naziv="Igraonica" v={r.secondRoom ? `${r.room.name} + ${r.secondRoom.name}` : r.room.name} />
            <Red naziv="Paket" v={`${r.package.name} (${brojDjece(r.numChildren)}${r.numAdults ? `, ${r.numAdults} odraslih` : ""})`} />
            {r.theme && <Red naziv="Tema" v={`${r.theme.emoji} ${r.theme.name}`} />}
            {r.childName && <Red naziv="Slavljenik" v={r.childName} />}
            {r.addOns.length > 0 && <Red naziv="Dodaci" v={r.addOns.map((a) => `${a.addOn.name} ×${a.quantity}`).join(", ")} />}
          </dl>
          <div className="mt-4 space-y-1 border-t border-black/5 pt-4 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-500">{potvrdjena ? hr.booking.ukupno : hr.booking.okvirnaCijena}</span>
              <span className="font-bold text-ink-900">{r.totalCents > 0 ? formatEur(r.totalCents) : hr.paketi.poDogovoru}</span>
            </div>
            {potvrdjena && r.paidCents > 0 && (
              <div className="flex justify-between"><span className="text-ink-500">Plaćeno</span><span className="text-mint-600">{formatEur(r.paidCents)}</span></div>
            )}
            {potvrdjena && r.totalCents - r.paidCents > 0 && (
              <div className="flex justify-between font-semibold"><span className="text-ink-700">{hr.booking.zaPlatitiUzivo}</span><span className="text-brand-600">{formatEur(r.totalCents - r.paidCents)}</span></div>
            )}
          </div>
          {potvrdjena && r.totalCents - r.paidCents > 0 && (
            <p className="mt-3 rounded-2xl bg-mint-500/10 px-4 py-2 text-xs text-mint-600">💶 {hr.booking.placanjeUzivoNapomena}</p>
          )}
          {r.status === "upit" && (
            <p className="mt-3 rounded-2xl bg-sun-100 px-4 py-2 text-xs text-brand-900">📨 {hr.booking.upitNapomena}</p>
          )}
          {racun && (
            <p className="mt-4 rounded-2xl bg-ink-50 px-4 py-2 text-xs text-ink-500">
              Račun br. {racun.number} · JIR: {racun.jir ?? "—"} · ZKI: {racun.zki ?? "—"}
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn-secondary">← Početna</Link>
          {potvrdjena && <PrintButton />}
        </div>
        {r.email && (r.status === "upit" || potvrdjena) && (
          <p className="mt-4 text-center text-xs text-ink-400">
            {potvrdjena
              ? `Potvrda je poslana na ${r.email}. Pohranite ovu stranicu ili je ispišite.`
              : `Potvrdu primitka upita poslali smo na ${r.email}.`}
          </p>
        )}
      </div>
    </div>
  );
}

function Red({ naziv, v }: { naziv: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-400">{naziv}</dt>
      <dd className="text-right font-medium text-ink-800">{v}</dd>
    </div>
  );
}

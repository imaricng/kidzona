"use client";

import { useRef, useState, useTransition } from "react";

export type RezultatUnosaRegistra = {
  ok: boolean;
  poruka: string;
};

/**
 * Brzi ručni unos djece i roditelja u bazu (npr. prepisivanje sa starih papira).
 * Unesena djeca odmah se pojavljuju u tražilici Dnevne igre (bez popupa suglasnosti),
 * a ne ulaze u promet niti u tablicu završenih boravaka.
 */
export function RucniUnosRegistra({
  akcija,
  brojRegistriranih,
}: {
  akcija: (formData: FormData) => Promise<RezultatUnosaRegistra>;
  brojRegistriranih: number;
}) {
  const [otvoreno, setOtvoreno] = useState(false);
  const [roditelj, setRoditelj] = useState("");
  const [dijete, setDijete] = useState("");
  const [telefon, setTelefon] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<RezultatUnosaRegistra | null>(null);
  const [dodanoOvaSesija, setDodanoOvaSesija] = useState(0);
  const [ceka, startTransition] = useTransition();

  const roditeljRef = useRef<HTMLInputElement>(null);
  const dijeteRef = useRef<HTMLInputElement>(null);

  function posalji(zadrziRoditelja: boolean) {
    const fd = new FormData();
    fd.set("roditelj", roditelj);
    fd.set("dijete", dijete);
    fd.set("telefon", telefon);
    fd.set("email", email);

    startTransition(async () => {
      const res = await akcija(fd);
      setStatus(res);
      if (res.ok) {
        setDodanoOvaSesija((n) => n + 1);
        setDijete("");
        if (!zadrziRoditelja) {
          setRoditelj("");
          setTelefon("");
          setEmail("");
          setTimeout(() => roditeljRef.current?.focus(), 0);
        } else {
          setTimeout(() => dijeteRef.current?.focus(), 0);
        }
      }
    });
  }

  function naSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    posalji(false);
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setOtvoreno((o) => !o);
            setStatus(null);
          }}
          className="btn-secondary !py-2 !text-sm"
        >
          {otvoreno ? "✕ Zatvori ručni unos" : "📝 Ručni unos u bazu"}
        </button>
        <span className="text-xs text-ink-400">
          Registrirano djece u bazi dnevne igre: <strong className="text-ink-600">{brojRegistriranih + dodanoOvaSesija}</strong>
        </span>
      </div>

      {otvoreno && (
        <form onSubmit={naSubmit} className="card mt-3 border-2 border-brand-200 bg-brand-50/40">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold text-brand-900">📝 Ručni unos u bazu (stari papiri)</h2>
              <p className="mt-0.5 text-xs text-ink-500">
                Upisana djeca ulaze u tražilicu dnevne igre s potvrđenom suglasnošću — <strong>ne ulaze u promet</strong> ni u završene boravke.
              </p>
            </div>
            {dodanoOvaSesija > 0 && (
              <span className="chip bg-mint-500/15 !text-xs font-semibold text-mint-600">
                Uneseno sada: {dodanoOvaSesija}
              </span>
            )}
          </div>

          {status && (
            <p
              role="status"
              className={`mt-3 rounded-2xl px-3.5 py-2 text-sm font-medium ${
                status.ok
                  ? "bg-mint-500/15 text-mint-600"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {status.poruka}
            </p>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">Ime i prezime roditelja *</span>
              <input
                ref={roditeljRef}
                name="roditelj"
                value={roditelj}
                onChange={(e) => setRoditelj(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                placeholder="npr. Ivana Tomić"
                className="input !py-2"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">Ime (i prezime) djeteta *</span>
              <input
                ref={dijeteRef}
                name="dijete"
                value={dijete}
                onChange={(e) => setDijete(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                placeholder="npr. Leon Sadžak"
                className="input !py-2"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">Telefon roditelja *</span>
              <input
                name="telefon"
                type="tel"
                inputMode="tel"
                value={telefon}
                onChange={(e) => setTelefon(e.target.value)}
                required
                maxLength={30}
                placeholder="npr. 095 575 9185"
                className="input !py-2"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink-600">E-mail roditelja (neobvezno)</span>
              <input
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={120}
                placeholder="ako je upisan"
                className="input !py-2"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setRoditelj("");
                setDijete("");
                setTelefon("");
                setEmail("");
                setStatus(null);
                roditeljRef.current?.focus();
              }}
              className="text-sm text-ink-400 hover:text-ink-600"
            >
              Očisti
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={ceka || !roditelj.trim() || !dijete.trim() || !telefon.trim()}
                onClick={() => posalji(true)}
                className="btn-secondary !py-2 !text-sm"
                title="Sprema dijete i zadržava istog roditelja i telefon za unos brata ili sestre"
              >
                + Spremi i dodaj brata/sestru
              </button>
              <button type="submit" disabled={ceka} className="btn-primary !py-2 !text-sm">
                {ceka ? "Spremam…" : "Spremi i dodaj novo"}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

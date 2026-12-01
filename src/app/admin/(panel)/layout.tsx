import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession, odjava } from "@/lib/auth";
import { hr } from "@/i18n/hr";
import { AdminOkvir } from "@/components/admin/AdminOkvir";
import { MobilniIzbornik } from "@/components/admin/MobilniIzbornik";
import { Logo } from "@/components/Logo";

export const dynamic = "force-dynamic";

async function odjavaAction() {
  "use server";
  await odjava();
  redirect("/admin");
}

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const sesija = await getSession();
  if (!sesija) redirect("/admin");
  // Roditelji nemaju pristup administraciji — preusmjeri na njihov portal.
  if (sesija.role === "roditelj") redirect("/portal");

  const mobilnaTraka = (
    <div className="sticky top-0 z-30 flex items-center justify-between border-b border-black/5 bg-white px-4 py-3 md:hidden">
      <MobilniIzbornik />
      <Link
        href="/admin/dashboard"
        aria-label={hr.admin.nadzornaPloca}
        className="absolute left-1/2 -translate-x-1/2 font-display font-extrabold text-brand-600"
      >
        <Logo size="sm" />
      </Link>
      <form action={odjavaAction}>
        <button type="submit" className="text-sm text-ink-500">{hr.admin.odjava}</button>
      </form>
    </div>
  );

  return (
    <AdminOkvir
      korisnikIme={sesija.name}
      korisnikRola={sesija.role}
      odjavaLabel={hr.admin.odjava}
      odjavaAction={odjavaAction}
      mobilnaTraka={mobilnaTraka}
    >
      {children}
    </AdminOkvir>
  );
}

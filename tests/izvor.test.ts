import { describe, expect, it } from "vitest";
import { opisIzvoraTekst, oznakaIzvora } from "@/lib/izvor";
import { bookingSchema } from "@/lib/validation";

describe("oznakaIzvora", () => {
  it("prepoznaje Google Ads preko gclid-a i kampanje", () => {
    expect(
      oznakaIzvora({
        source: "web",
        gclid: "CjwKCAiA123",
        utmCampaign: "rodjendani-ng",
      }),
    ).toEqual({
      kanal: "Google Ads",
      detalj: "rodjendani-ng",
      ton: "ads",
    });
  });

  it("prepoznaje Google Ads preko UTM parametara bez gclid-a", () => {
    expect(
      oznakaIzvora({
        source: "web",
        utmSource: "google",
        utmMedium: "cpc",
        utmTerm: "igraonica nova gradiska",
      }),
    ).toEqual({
      kanal: "Google Ads",
      detalj: "igraonica nova gradiska",
      ton: "ads",
    });
  });

  it("prepoznaje Meta oglas preko fbclid-a", () => {
    expect(
      oznakaIzvora({
        source: "web",
        fbclid: "IwAR0abc123",
        utmCampaign: "proljece-promo",
      }),
    ).toEqual({
      kanal: "Meta oglas",
      detalj: "proljece-promo",
      ton: "meta",
    });
  });

  it("prepoznaje Meta oglas preko UTM-a", () => {
    expect(
      oznakaIzvora({
        source: "web",
        utmSource: "meta",
        utmMedium: "paid_social",
        utmContent: "video-kids-play",
      }),
    ).toEqual({
      kanal: "Meta oglas",
      detalj: "video-kids-play",
      ton: "meta",
    });
  });

  it("prepoznaje organski Google, Facebook i Instagram iz referrera", () => {
    expect(oznakaIzvora({ source: "web", referrer: "https://www.google.hr/search?q=kidzona" })).toEqual({
      kanal: "Google (organski)",
      ton: "organic",
    });
    expect(oznakaIzvora({ source: "web", referrer: "https://l.instagram.com/" })).toEqual({
      kanal: "Instagram",
      ton: "social",
    });
    expect(oznakaIzvora({ source: "web", referrer: "https://m.facebook.com/" })).toEqual({
      kanal: "Facebook",
      ton: "social",
    });
  });

  it("razlikuje direktan dolazak, stariji web upit i ručni unos", () => {
    expect(oznakaIzvora({ source: "web", landingPath: "/" })).toEqual({
      kanal: "Direktno",
      ton: "direct",
    });
    expect(oznakaIzvora({ source: "web" })).toEqual({
      kanal: "Web upit",
      ton: "ostalo",
    });
    expect(oznakaIzvora({ source: "admin" })).toEqual({
      kanal: "Ručni unos",
      ton: "admin",
    });
  });

  it("formatira tekstualni opis za e-poštu", () => {
    expect(opisIzvoraTekst({ source: "web", gclid: "abc", utmCampaign: "search-ng" })).toBe(
      "Google Ads (search-ng)",
    );
    expect(opisIzvoraTekst({ source: "web", referrer: "https://www.google.com/" })).toBe(
      "Google (organski)",
    );
  });
});

describe("bookingSchema izvor validacija", () => {
  const baza = {
    dateISO: "2026-12-20",
    slotStart: "16:00",
    roomId: "room-1",
    packageId: "pkg-1",
    numChildren: 10,
    parentName: "Ana Horvat",
    email: "ana@example.com",
    phone: "0911234567",
    childName: "Luka",
    childBirthDate: "2020-05-10",
    gdprConsent: true as const,
    waiverAccepted: true as const,
  };

  it("prihvaća upit bez izvora i s punim izvorom", () => {
    expect(bookingSchema.safeParse(baza).success).toBe(true);
    const res = bookingSchema.safeParse({
      ...baza,
      izvor: {
        utmSource: "  meta ",
        utmMedium: "paid_social",
        utmCampaign: "rodjendani",
        gclid: "",
        fbclid: "fb123",
        referrer: "https://l.instagram.com/",
        landingPath: "/rezervacija",
      },
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.izvor?.utmSource).toBe("meta");
      expect(res.data.izvor?.gclid).toBeNull();
      expect(res.data.izvor?.fbclid).toBe("fb123");
    }
  });
});

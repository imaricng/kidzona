import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { trackMeta } from "../src/lib/meta";
import { PRIVOLA_KLJUC } from "../src/lib/privola";
import {
  normalizirajEmailZaMeta,
  normalizirajTelefonZaMeta,
  sha256Hex,
  META_GRAPH_API_VERSION,
} from "../src/lib/meta-capi";

function postaviPreglednik(privola: string | null, fbq?: (...args: unknown[]) => void) {
  vi.stubGlobal("window", fbq ? { fbq } : {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === PRIVOLA_KLJUC ? privola : null),
    setItem: () => {},
  });
}

describe("trackMeta (klijentski helper)", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ne radi ništa ako window.fbq ne postoji", () => {
    postaviPreglednik("prihvaceno");
    expect(trackMeta("ViewContent", { content_name: "Kids Play" })).toBe(false);
  });

  it("ne radi ništa ako privola nije dana", () => {
    const fbq = vi.fn();
    postaviPreglednik(null, fbq);
    expect(trackMeta("ViewContent", { content_name: "Kids Play" })).toBe(false);
    expect(fbq).not.toHaveBeenCalled();

    postaviPreglednik("odbijeno", fbq);
    expect(trackMeta("Lead", { value: 200 }, "evt-1")).toBe(false);
    expect(fbq).not.toHaveBeenCalled();
  });

  it("šalje događaj s parametrima i eventID-jem kad je privola dana", () => {
    const fbq = vi.fn();
    postaviPreglednik("prihvaceno", fbq);

    expect(trackMeta("PageView")).toBe(true);
    expect(fbq).toHaveBeenLastCalledWith("track", "PageView");

    expect(trackMeta("Contact", { content_name: "Kids Play" })).toBe(true);
    expect(fbq).toHaveBeenLastCalledWith("track", "Contact", { content_name: "Kids Play" });

    expect(
      trackMeta(
        "Lead",
        { value: 180, currency: "EUR", content_name: "Standard", content_category: "Kids Play" },
        "res-123",
      ),
    ).toBe(true);
    expect(fbq).toHaveBeenLastCalledWith(
      "track",
      "Lead",
      { value: 180, currency: "EUR", content_name: "Standard", content_category: "Kids Play" },
      { eventID: "res-123" },
    );
  });
});

describe("Meta CAPI normalizacija i slanje", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("normalizira email i hrvatske brojeve telefona", () => {
    expect(normalizirajEmailZaMeta("  Ana.Horvat@Example.HR  ")).toBe("ana.horvat@example.hr");
    expect(normalizirajTelefonZaMeta("091 123 4567")).toBe("385911234567");
    expect(normalizirajTelefonZaMeta("+385 98/555-666")).toBe("38598555666");
    expect(normalizirajTelefonZaMeta("00385 95 111 222")).toBe("38595111222");
    expect(normalizirajTelefonZaMeta("")).toBe("");
  });

  it("tiho preskače slanje ako META_CAPI_TOKEN nije postavljen", async () => {
    vi.stubEnv("META_CAPI_TOKEN", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    vi.resetModules();
    const { posaljiMetaLeadCapi } = await import("../src/lib/meta-capi");
    await posaljiMetaLeadCapi({
      eventId: "res-1",
      eventSourceUrl: "https://kidzona.hr/rezervacija",
      email: "roditelj@primjer.hr",
      phone: "0911234567",
      value: 180,
      contentName: "Standard",
      contentCategory: "Kids Play",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("šalje hashirani payload na Graph API s istim event_id i test_event_code", async () => {
    vi.stubEnv("META_CAPI_TOKEN", "tajni-token");
    vi.stubEnv("META_TEST_EVENT_CODE", "TEST999");
    vi.stubEnv("NEXT_PUBLIC_META_PIXEL_ID", "5780796832144398");

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "{}" });
    vi.stubGlobal("fetch", fetchMock);

    vi.resetModules();
    const { posaljiMetaLeadCapi } = await import("../src/lib/meta-capi");
    await posaljiMetaLeadCapi({
      eventId: "res-42",
      eventSourceUrl: "https://kidzona.hr/rezervacija",
      email: "Roditelj@Primjer.HR ",
      phone: "091 222 3333",
      clientIpAddress: "1.2.3.4",
      clientUserAgent: "TestAgent/1.0",
      fbp: "fb.1.123.456",
      fbc: "fb.1.123.abc",
      value: 220,
      contentName: "Premium",
      contentCategory: "Kids Challenge",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://graph.facebook.com/${META_GRAPH_API_VERSION}/5780796832144398/events?access_token=tajni-token`,
    );
    expect(init.method).toBe("POST");

    const body = JSON.parse(init.body as string);
    expect(body.test_event_code).toBe("TEST999");
    expect(body.data).toHaveLength(1);
    const evt = body.data[0];
    expect(evt.event_name).toBe("Lead");
    expect(evt.event_id).toBe("res-42");
    expect(evt.action_source).toBe("website");
    expect(evt.event_source_url).toBe("https://kidzona.hr/rezervacija");
    expect(evt.user_data.em).toEqual([sha256Hex("roditelj@primjer.hr")]);
    expect(evt.user_data.ph).toEqual([sha256Hex("385912223333")]);
    expect(evt.user_data.client_ip_address).toBe("1.2.3.4");
    expect(evt.user_data.client_user_agent).toBe("TestAgent/1.0");
    expect(evt.user_data.fbp).toBe("fb.1.123.456");
    expect(evt.user_data.fbc).toBe("fb.1.123.abc");
    expect(evt.custom_data).toEqual({
      value: 220,
      currency: "EUR",
      content_name: "Premium",
      content_category: "Kids Challenge",
    });
    // Provjera da nehashirani osobni podaci nigdje nisu u tijelu zahtjeva.
    expect(init.body).not.toContain("roditelj@primjer.hr");
    expect(init.body).not.toContain("091 222 3333");
    expect(init.body).not.toContain("385912223333");
  });

  it("ne baca iznimku ako Meta API padne ili istekne timeout", async () => {
    vi.stubEnv("META_CAPI_TOKEN", "tajni-token");
    const fetchMock = vi.fn().mockRejectedValue(new Error("timeout"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", fetchMock);

    vi.resetModules();
    const { posaljiMetaLeadCapi } = await import("../src/lib/meta-capi");
    await expect(
      posaljiMetaLeadCapi({
        eventId: "res-err",
        eventSourceUrl: "https://kidzona.hr/rezervacija",
        email: "a@b.hr",
        phone: "0911111111",
        value: 150,
        contentName: "Standard",
        contentCategory: "Kids Play",
      }),
    ).resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

import { describe, it, expect } from "vitest";
import { cijenaBoravka, formatTrajanje, imeZaCrm, jePrviDolazakNaIgru, minuteBoravka } from "../src/lib/dnevna-igra";

describe("dnevna igra — trajanje boravka", () => {
  it("računa cijele minute", () => {
    expect(minuteBoravka(new Date("2026-10-23T10:00:00Z"), new Date("2026-10-23T11:35:59Z"))).toBe(95);
    expect(minuteBoravka(new Date("2026-10-23T10:00:00Z"), new Date("2026-10-23T09:00:00Z"))).toBe(0);
  });
  it("formatira sate i minute", () => {
    expect(formatTrajanje(45)).toBe("45 min");
    expect(formatTrajanje(60)).toBe("1 h 00 min");
    expect(formatTrajanje(125)).toBe("2 h 05 min");
  });
});

describe("dnevna igra — ime za CRM", () => {
  it("uzima samo prvo ime", () => {
    expect(imeZaCrm("Mia Horvat")).toBe("Mia");
    expect(imeZaCrm("  Ana-Marija   Kovač ")).toBe("Ana-Marija");
  });
});

describe("dnevna igra — cijena (prvi sat, pa polusati uz 10 min tolerancije)", () => {
  it("prvi sat je najmanja naplata", () => {
    expect(cijenaBoravka(0)).toBe(600);
    expect(cijenaBoravka(45)).toBe(600);
    expect(cijenaBoravka(70)).toBe(600);
  });
  it("svakih daljnjih započetih 30 min nakon tolerancije", () => {
    expect(cijenaBoravka(71)).toBe(900);
    expect(cijenaBoravka(100)).toBe(900);
    expect(cijenaBoravka(101)).toBe(1200);
    expect(cijenaBoravka(130)).toBe(1200);
    expect(cijenaBoravka(131)).toBe(1500);
  });
});

describe("dnevna igra — provjera prvog dolaska (suglasnost)", () => {
  const raniji = [
    { dijete: "Luka Ivanović", telefon: "095 123 4567", izvor: "dnevna-igra" as const },
    { dijete: "Mia", telefon: "091 222 3333", izvor: "crm" as const },
  ];

  it("novo dijete ima prvi dolazak (prikazuje suglasnost)", () => {
    expect(jePrviDolazakNaIgru("Marko Kovač", "098 111 2222", raniji)).toBe(true);
  });

  it("dijete koje je već bilo na dnevnoj igri ne prikazuje suglasnost ponovno", () => {
    expect(jePrviDolazakNaIgru("Luka Ivanović", "0951234567", raniji)).toBe(false);
    expect(jePrviDolazakNaIgru("  luka  ivanovic ", "+385 95 123 4567", raniji)).toBe(false);
  });

  it("brat ili sestra s istim telefonom ali drugim imenom ima prvi dolazak", () => {
    expect(jePrviDolazakNaIgru("Ana Ivanović", "095 123 4567", raniji)).toBe(true);
  });

  it("dijete koje je bilo samo na rođendanu (CRM) prvi put na dnevnoj igri prikazuje suglasnost", () => {
    expect(jePrviDolazakNaIgru("Mia", "091 222 3333", raniji)).toBe(true);
  });
});

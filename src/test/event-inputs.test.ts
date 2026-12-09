import { describe, expect, it } from "vitest";
import {
  dateInputToISO,
  dateISOToInput,
  formatDateInput,
  formatTimeForDisplay,
  timeFrom24Hour,
  timeTo24Hour,
} from "@/lib/event-inputs";

describe("event date and time inputs", () => {
  it("formats dates with exactly four year digits", () => {
    expect(formatDateInput("3112202612345")).toBe("31/12/2026");
    expect(formatDateInput("1205")).toBe("12/05");
  });

  it("validates calendar dates and converts them to stored ISO values", () => {
    expect(dateInputToISO("29/02/2028")).toBe("2028-02-29");
    expect(dateInputToISO("29/02/2027")).toBeNull();
    expect(dateInputToISO("31/04/2028")).toBeNull();
    expect(dateInputToISO("01/01/10000")).toBeNull();
    expect(dateISOToInput("2028-02-29")).toBe("29/02/2028");
    expect(dateISOToInput("2027-02-29")).toBe("");
  });

  it("converts 12-hour selections to and from 24-hour stored times", () => {
    expect(timeTo24Hour("12", "00", "AM")).toBe("00:00");
    expect(timeTo24Hour("12", "15", "PM")).toBe("12:15");
    expect(timeTo24Hour("6", "30", "PM")).toBe("18:30");
    expect(timeTo24Hour("13", "30", "PM")).toBeNull();
    expect(timeFrom24Hour("00:05")).toEqual({ hour: "12", minute: "05", period: "AM" });
    expect(timeFrom24Hour("23:45")).toEqual({ hour: "11", minute: "45", period: "PM" });
    expect(formatTimeForDisplay("18:30")).toBe("6:30 PM");
  });
});

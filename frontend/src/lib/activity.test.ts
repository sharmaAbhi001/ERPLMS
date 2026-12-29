import { describe, expect, it } from "vitest";
import { activityTitle } from "./activity";

describe("activityTitle", () => {
  it("says what happened, how much and for whom", () => {
    expect(activityTitle({ action: "FEE_REFUND_RECORDED", student: "Asha Rao", amount: 1200 })).toBe("Gave a refund of ₹1,200 for Asha Rao");
  });
  it("never shows a raw code", () => {
    expect(activityTitle({ action: "SOME_NEW_ACTION", student: null, amount: null })).toBe("Some new action");
  });
});

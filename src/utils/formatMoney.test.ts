import { expect, it } from "vitest";

import { formatDecimalMoney, formatMoney } from "./formatMoney";

it("formats cents as currency", () => {
	expect(formatMoney(1050, "USD")).toBe("$10.50");
	expect(formatMoney(10, "USD")).toBe("$0.10");
});

it("formats a server decimal string as currency", () => {
	expect(formatDecimalMoney("38.00", "USD")).toBe("$38.00");
	expect(formatDecimalMoney("0.10", "USD")).toBe("$0.10");
});

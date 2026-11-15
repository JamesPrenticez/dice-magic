import { useRef } from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { useFocusTrap } from "./use-focus-trap";

function Trap({ active = true }: { active?: boolean }) {
	const ref = useRef<HTMLDivElement>(null);
	useFocusTrap(ref, active);
	return (
		<div ref={ref} data-testid="trap">
			<button>inside</button>
		</div>
	);
}

it("makes everything outside the trapped element inert, and restores it once the trap unmounts", () => {
	const { rerender } = render(
		<>
			<button data-testid="page">page</button>
			<Trap />
		</>
	);
	const page = screen.getByTestId("page");
	expect(page).toHaveAttribute("inert");

	rerender(<button data-testid="page">page</button>);
	expect(page).not.toHaveAttribute("inert");
});

it("does nothing while inactive", () => {
	render(
		<>
			<button data-testid="page">page</button>
			<Trap active={false} />
		</>
	);

	expect(screen.getByTestId("page")).not.toHaveAttribute("inert");
});

it("returns focus to whatever opened the trap when it unmounts", () => {
	const opener = document.createElement("button");
	document.body.append(opener);
	opener.focus();

	const { unmount } = render(<Trap />);
	unmount();

	expect(opener).toHaveFocus();
	opener.remove();
});

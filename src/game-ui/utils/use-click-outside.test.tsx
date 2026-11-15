import { useRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useClickOutside } from "./use-click-outside";

function Harness({ onOutside }: { onOutside: () => void }) {
	const ref = useRef<HTMLDivElement>(null);
	useClickOutside(ref, onOutside);
	return (
		<>
			<div ref={ref}>
				<button>inside</button>
			</div>
			<button>outside</button>
			<button data-ignore-click-away>ignored</button>
		</>
	);
}

it("calls back on a mousedown outside the element", () => {
	const onOutside = vi.fn();
	render(<Harness onOutside={onOutside} />);

	fireEvent.mouseDown(screen.getByText("outside"));

	expect(onOutside).toHaveBeenCalledOnce();
});

it("ignores a mousedown inside the element", () => {
	const onOutside = vi.fn();
	render(<Harness onOutside={onOutside} />);

	fireEvent.mouseDown(screen.getByText("inside"));

	expect(onOutside).not.toHaveBeenCalled();
});

it("ignores a mousedown on anything marked data-ignore-click-away", () => {
	const onOutside = vi.fn();
	render(<Harness onOutside={onOutside} />);

	fireEvent.mouseDown(screen.getByText("ignored"));

	expect(onOutside).not.toHaveBeenCalled();
});

import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import { makeBet } from "@utils/roundFixtures";
import { SFX } from "@utils/sound";

import { AudioSync } from "./AudioSync";

const sound = vi.hoisted(() => ({ playMusic: vi.fn(), playSfx: vi.fn(), stopSfx: vi.fn(), setMuted: vi.fn() }));
vi.mock("@utils/sound", async importOriginal => ({ ...(await importOriginal<object>()), ...sound }));

afterEach(() => {
	useRoundStore.setState({ round: null, bet: null });
	vi.clearAllMocks();
});

it("plays the round sound when the dice start rolling", () => {
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	expect(sound.playSfx).not.toHaveBeenCalled();
	rerender(<AudioSync playing resultOpen={false} />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.play);
});

it("plays the win sound when a winning result opens", () => {
	useRoundStore.setState({ bet: makeBet({ status: "won", payout: "3.80" }) });
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	rerender(<AudioSync playing={false} resultOpen />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.win);
});

it("plays the fail sound when a losing result opens", () => {
	useRoundStore.setState({ bet: makeBet({ status: "lost", payout: "0.00" }) });
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	rerender(<AudioSync playing={false} resultOpen />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.fail);
});

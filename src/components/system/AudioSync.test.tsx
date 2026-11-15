import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import { SFX } from "@utils/sound";

import { AudioSync } from "./AudioSync";

const sound = vi.hoisted(() => ({ playMusic: vi.fn(), playSfx: vi.fn(), stopSfx: vi.fn(), setMuted: vi.fn() }));
vi.mock("@utils/sound", async importOriginal => ({ ...(await importOriginal<object>()), ...sound }));

afterEach(() => {
	useRoundStore.setState({ round: null });
	vi.clearAllMocks();
});

const settle = (net: string) =>
	useRoundStore.setState({
		round: {
			roundId: "r1",
			status: "completed",
			stake: "1.00",
			outcome: { multiplier: "2.00" },
			payout: { total: "2.00", wagered: "1.00", net }
		}
	});

it("plays the round sound when a round starts playing", () => {
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	expect(sound.playSfx).not.toHaveBeenCalled();
	rerender(<AudioSync playing resultOpen={false} />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.play);
});

it("plays the win sound when a winning result opens", () => {
	settle("1.00");
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	rerender(<AudioSync playing={false} resultOpen />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.win);
});

it("plays the fail sound when a losing result opens", () => {
	settle("-1.00");
	const { rerender } = render(<AudioSync playing={false} resultOpen={false} />);
	rerender(<AudioSync playing={false} resultOpen />);
	expect(sound.playSfx).toHaveBeenCalledWith(SFX.fail);
});

"""One simulation = one pre-simulated dice round, paid for the colour this bet mode backs."""

import json
import os

from game_config import (
    BASE_MULTIPLIER,
    BULLSEYE_MULTIPLIER,
    BULLSEYE_RADIUS_CM,
    MAX_WIN_MULTIPLIER,
    REFUND_MULTIPLIER,
    TWENTY_MULTIPLIER,
)
from game_override import GameStateOverride
from src.events.events import *

TIER_MULTIPLIER = {
    "base": BASE_MULTIPLIER,
    "twenty": TWENTY_MULTIPLIER,
    "bullseye": BULLSEYE_MULTIPLIER,
    "max": MAX_WIN_MULTIPLIER,
}


def tier_of(die):
    """What a winning die earned: a 20, a place inside the bullseye (inclusive), both (the max win), or neither."""
    twenty = die["face"] == 20
    bullseye = die["distance"] <= BULLSEYE_RADIUS_CM
    return "max" if twenty and bullseye else "bullseye" if bullseye else "twenty" if twenty else "base"


def win_multiplier(tier, tied):
    """What one of `tied` winners pays for `tier`, as a multiple of the stake."""
    return round(TIER_MULTIPLIER[tier] / tied, 2)


def payout_multiplier(colour, winners, dice):
    """What a bet on `colour` pays, as a multiple of the stake."""
    if not winners:
        return REFUND_MULTIPLIER
    if colour not in winners:
        return 0
    die = next(d for d in dice if d["colour"] == colour)
    return win_multiplier(tier_of(die), len(winners))


class GameState(GameStateOverride):
    """Handle all game-logic and event updates for a given simulation number."""

    def run_spin(self, sim, simulation_seed=None):
        self.reset_seed(sim)
        self.repeat = True
        while self.repeat:
            self.reset_book()

            with open(os.path.join(self.config.rounds_path, f"{sim}.json")) as f:
                dice_round = json.load(f)
            winners, dice = dice_round["winners"], dice_round["dice"]
            win = payout_multiplier(self.betmode, winners, dice)
            self.win_manager.update_spinwin(win)
            self.win_manager.update_gametype_wins(self.gametype)

            # What the paying die earned, for the screen to announce: the bettor's own die if it won, else the winner's.
            paying = self.betmode if self.betmode in winners else (winners[0] if winners else None)
            tier = tier_of(next(d for d in dice if d["colour"] == paying)) if paying else "base"
            bonus = None if tier == "base" else tier

            self.book.add_event({"index": len(self.book.events), "type": "diceRound", **dice_round, "bonus": bonus})
            self.evaluate_finalwin()

        self.imprint_wins()

    def run_freespin(self):
        pass

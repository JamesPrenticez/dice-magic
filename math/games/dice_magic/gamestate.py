"""One simulation = one pre-simulated dice round, paid for the colour this bet mode backs."""

import json
import os

from game_config import REFUND_MULTIPLIER, WIN_MULTIPLIER
from game_override import GameStateOverride
from src.events.events import *


def payout_multiplier(colour, winners):
    """What a bet on `colour` pays, as a multiple of the stake."""
    if not winners:
        return REFUND_MULTIPLIER
    if colour not in winners:
        return 0
    return round(WIN_MULTIPLIER / len(winners), 2)


class GameState(GameStateOverride):
    """Handle all game-logic and event updates for a given simulation number."""

    def run_spin(self, sim, simulation_seed=None):
        self.reset_seed(sim)
        self.repeat = True
        while self.repeat:
            self.reset_book()

            with open(os.path.join(self.config.rounds_path, f"{sim}.json")) as f:
                dice_round = json.load(f)
            win = payout_multiplier(self.betmode, dice_round["winners"])
            self.win_manager.update_spinwin(win)
            self.win_manager.update_gametype_wins(self.gametype)

            self.book.add_event({"index": len(self.book.events), "type": "diceRound", **dice_round})
            self.evaluate_finalwin()

        self.imprint_wins()

    def run_freespin(self):
        pass

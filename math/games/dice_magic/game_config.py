"""Dice Magic: four D20s are thrown into a wall-less arena and a player bets on one colour. The rounds come from the
TypeScript physics (server/scripts/generate-rounds.ts); this game turns each into a book per colour and owns the odds."""

import os

from src.config.config import BetMode, Config
from src.config.distributions import Distribution
from src.config.paths import PATH_TO_GAMES

COLOURS = ["red", "green", "blue", "purple"]

# The odds live here and nowhere else: a lone winner pays this many times the stake; tied winners split it; if every
# die is eliminated the stake is refunded (1x); anything else pays 0.
WIN_MULTIPLIER = 3.8
REFUND_MULTIPLIER = 1.0


class GameConfig(Config):
    """One bet mode per colour; every mode reads the same pre-simulated rounds."""

    def __init__(self):
        super().__init__()
        self.game_id = "dice_magic"
        self.provider_numer = 0
        self.working_name = "Dice Magic"
        self.wincap = WIN_MULTIPLIER
        self.win_type = "other"
        self.rtp = 0.95
        self.construct_paths()
        self.rounds_path = os.path.join(PATH_TO_GAMES, self.game_id, "rounds")

        self.num_reels = 0
        self.num_rows = [0] * self.num_reels
        self.paytable = {}
        self.include_padding = False
        self.special_symbols = {"wild": [], "scatter": [], "multiplier": []}

        self.freespin_triggers = {self.basegame_type: {}, self.freegame_type: {}}
        self.anticipation_triggers = {self.basegame_type: 0, self.freegame_type: 0}

        self.bet_modes = [
            BetMode(
                name=colour,
                cost=1.0,
                rtp=self.rtp,
                max_win=self.wincap,
                auto_close_disabled=False,
                is_feature=True,
                is_buybonus=False,
                distributions=[
                    Distribution(
                        criteria="basegame",
                        quota=1.0,
                        conditions={"reel_weights": {}, "force_wincap": False, "force_freegame": False},
                    ),
                ],
            )
            for colour in COLOURS
        ]

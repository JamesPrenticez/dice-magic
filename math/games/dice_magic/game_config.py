"""Dice Magic: four D20s are thrown into a wall-less arena and a player bets on one colour. The rounds come from the
TypeScript physics (server/scripts/generate-rounds.ts); this game turns each into a book per colour and owns the odds."""

import os

from src.config.config import BetMode, Config
from src.config.distributions import Distribution
from src.config.paths import PATH_TO_GAMES

COLOURS = ["red", "green", "blue", "purple"]

# The odds live here and nowhere else. A winning die pays by what it shows and where it rests, as a multiple of the stake:
# a plain win, a win on a 20, a win inside the bullseye (within BULLSEYE_RADIUS_CM of the centre), or a 20 inside the
# bullseye, which is the max win. Tied winners split their die's payout; if every die is eliminated the stake is
# refunded (1x); anything else pays 0. The plain win is solved so the game's RTP lands on `rtp` below.
BASE_MULTIPLIER = 3.22
TWENTY_MULTIPLIER = 5.0
BULLSEYE_MULTIPLIER = 7.0
MAX_WIN_MULTIPLIER = 50.0
BULLSEYE_RADIUS_CM = 2.0
REFUND_MULTIPLIER = 1.0


class GameConfig(Config):
    """One bet mode per colour; every mode reads the same pre-simulated rounds."""

    def __init__(self):
        super().__init__()
        self.game_id = "dice_magic"
        self.provider_numer = 0
        self.working_name = "Dice Magic"
        self.wincap = MAX_WIN_MULTIPLIER
        self.win_type = "other"
        # Stake requires every mode's RTP between 96.0% and 96.7%: aim for the middle of the band.
        self.rtp = 0.963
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

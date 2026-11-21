"""Generates the Dice Magic books: one per bet colour, from the rounds in ./rounds (see generate-rounds.ts).

    python math/games/dice_magic/run.py [rounds]

Then tunes each colour's lookup-table weights to the target RTP, writes the payout table (odds.json) and copies the
publish files to server/data/.
"""

import json
import os
import shutil
import sys

# The SDK (src/, utils/) is the math/ folder itself; no `pip install -e` needed.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from game_config import BULLSEYE_RADIUS_CM, COLOURS, REFUND_MULTIPLIER, GameConfig
from gamestate import TIER_MULTIPLIER, GameState, win_multiplier
from src.state.run_sims import create_books
from src.write_data.write_configs import generate_configs

WEIGHT_UNIT = 1_000_000
SERVER_DATA = os.path.join(os.path.dirname(__file__), "..", "..", "..", "server", "data")


def tune_weights(config, colour):
    """Reweights a colour's lookup table so its RTP is config.rtp and it wins exactly 1 round in len(COLOURS).

    The second condition is the spec's "identical odds": the physics makes every colour win a quarter of the rounds, but
    the few max-win rounds fall unevenly between colours in a fixed sample, and a single factor on every paying round
    would skew a colour's win chance (and hit rate) to make up for it. Two factors fix both: `a` on the plain paying
    rounds and `m` on the max-win rounds (a 20 in the bullseye), solved in closed form from
        a*n_plain + m*n_max = W                       (win weight, W = losing weight / (colours - 1))
        a*s_plain + m*s_max = rtp * (W + losing)      (s = sum of the payouts, as multiples of the stake)
    With no max-win round in the sample there is only `a`, and the win chance is whatever the sample gives.
    """
    base = os.path.join(config.library_path, "lookup_tables", f"lookUpTable_{colour}.csv")
    path = os.path.join(config.publish_path, f"lookUpTable_{colour}_0.csv")
    with open(base) as f:
        rows = [tuple(int(x) for x in line.split(",")) for line in f if line.strip()]
    losing = sum(1 for r in rows if r[2] == 0)
    top = round(config.wincap * 100)
    plain = [r[2] / 100 for r in rows if 0 < r[2] < top]
    biggest = [r[2] / 100 for r in rows if r[2] >= top]
    if biggest:
        win = losing / (len(COLOURS) - 1)
        total = config.rtp * (win + losing)
        det = len(plain) * sum(biggest) - len(biggest) * sum(plain)
        a = (win * sum(biggest) - len(biggest) * total) / det
        m = (len(plain) * total - sum(plain) * win) / det
        if a <= 0 or m <= 0:
            raise ValueError(f"{colour}: no positive weights give RTP {config.rtp} and an even win chance (a={a}, m={m})")
    else:
        a = m = config.rtp * losing / (sum(plain) - config.rtp * len(plain))
    weights = {r[0]: WEIGHT_UNIT if r[2] == 0 else round((m if r[2] >= top else a) * WEIGHT_UNIT) for r in rows}
    with open(path, "w") as f:
        f.writelines(f"{sim},{weights[sim]},{pay}\n" for sim, _, pay in rows)
    total_weight = sum(weights.values())
    rtp = sum(weights[sim] * pay / 100 for sim, _, pay in rows) / total_weight
    wins = sum(weights[sim] for sim, _, pay in rows if pay > 0) / total_weight
    print(f"{colour}: plain wins x{a:.4f}, max wins x{m:.4f} -> RTP {rtp:.4f}, win chance {wins:.4f}")


def write_odds(config):
    """Publishes the payout table the multiplayer server pays from, so it holds no odds of its own: what a winning die
    pays for each tier (plain, a 20, the bullseye, both) and each number of tied winners, the bullseye's radius, and
    the refund when every die is eliminated. Straight from `win_multiplier`, the same function that prices the
    single-player books."""
    odds = {
        "refund": REFUND_MULTIPLIER,
        "bullseyeRadius": BULLSEYE_RADIUS_CM,
        "win": {
            tier: {str(n): win_multiplier(tier, n) for n in range(1, len(COLOURS) + 1)} for tier in TIER_MULTIPLIER
        },
    }
    with open(os.path.join(config.publish_path, "odds.json"), "w") as f:
        json.dump(odds, f, indent=2)
    print(f"odds: {odds}")


if __name__ == "__main__":
    config = GameConfig()
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else len(os.listdir(config.rounds_path))
    gamestate = GameState(config)
    create_books(
        gamestate,
        config,
        {colour: rounds for colour in COLOURS},
        batch_size=50000,
        threads=1,
        compress=True,
        profiling=False,
    )
    for colour in COLOURS:
        tune_weights(config, colour)
    generate_configs(gamestate)  # after tuning: it hashes the lookup tables
    write_odds(config)

    shutil.rmtree(SERVER_DATA, ignore_errors=True)
    shutil.copytree(config.publish_path, SERVER_DATA)
    print(f"Copied publish files to {os.path.abspath(SERVER_DATA)}")

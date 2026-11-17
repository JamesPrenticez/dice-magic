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

from game_config import COLOURS, GameConfig
from gamestate import GameState, payout_multiplier
from src.state.run_sims import create_books
from src.write_data.write_configs import generate_configs

WEIGHT_UNIT = 1_000_000
SERVER_DATA = os.path.join(os.path.dirname(__file__), "..", "..", "..", "server", "data")


def tune_weights(config, colour):
    """Reweights a colour's lookup table so its RTP is exactly config.rtp.

    A round either pays or it doesn't, so one factor `a` on the paying rounds is enough (the SDK's Rust optimiser
    solves problems with many win bands; this game has one): RTP = a*S / (a*n_paying + n_losing).
    """
    base = os.path.join(config.library_path, "lookup_tables", f"lookUpTable_{colour}.csv")
    path = os.path.join(config.publish_path, f"lookUpTable_{colour}_0.csv")
    with open(base) as f:
        rows = [tuple(int(x) for x in line.split(",")) for line in f if line.strip()]
    paying = [r for r in rows if r[2] > 0]
    total_pay = sum(r[2] for r in paying) / 100
    losing = len(rows) - len(paying)
    a = config.rtp * losing / (total_pay - config.rtp * len(paying))
    weights = {r[0]: round(a * WEIGHT_UNIT) if r[2] > 0 else WEIGHT_UNIT for r in rows}
    with open(path, "w") as f:
        f.writelines(f"{sim},{weights[sim]},{pay}\n" for sim, _, pay in rows)
    rtp = sum(weights[sim] * pay / 100 for sim, _, pay in rows) / sum(weights.values())
    print(f"{colour}: paying rounds weighted x{a:.4f} -> RTP {rtp:.4f}")


def write_odds(config):
    """Publishes the payout table the multiplayer server pays from, so it holds no odds of its own: the multiple a
    colour pays for each number of tied winners, and the refund when every die is eliminated. Straight from
    `payout_multiplier`, the same function that prices the single-player books."""
    odds = {
        "refund": payout_multiplier("red", []),
        "win": {str(n): payout_multiplier("red", COLOURS[:n]) for n in range(1, len(COLOURS) + 1)},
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

"""
Kinetic host agent — run this on a GPU machine to share it.

    python agent.py                      # normal run
    python agent.py --enroll ket_...     # first run: link this machine to your account
    python agent.py --reconfigure        # change how much VRAM/CPU/RAM you share

The code lives in the kinetic_agent/ package next to this file.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from kinetic_agent.main import main  # noqa: E402

if __name__ == "__main__":
    main()

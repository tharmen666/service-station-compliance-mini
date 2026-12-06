"""
Records every Nelly line in the Demo video voice (Microsoft Neural en-ZA-LukeNeural)
using edge-tts, from scripts/nelly-voice-manifest.json into public/voice/nelly/<id>.mp3.

Already-recorded clips are skipped; pass --force to re-record all of them.
Usage:  python scripts/generate_nelly_voice.py [--force]
"""
import asyncio
import json
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "scripts" / "nelly-voice-manifest.json"


async def main() -> int:
    force = "--force" in sys.argv
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    voice = manifest["voice"]
    clips = manifest["clips"]
    out_dir = ROOT / "public" / "voice" / "nelly"
    out_dir.mkdir(parents=True, exist_ok=True)

    made = skipped = failed = 0
    for i, clip in enumerate(clips, 1):
        target = ROOT / clip["file"]
        if target.exists() and target.stat().st_size > 0 and not force:
            skipped += 1
            continue
        print(f"[{i}/{len(clips)}] {clip['source']} -> {target.name}")
        try:
            await edge_tts.Communicate(clip["text"], voice).save(str(target))
            made += 1
        except Exception as exc:  # keep going, report at the end
            failed += 1
            print(f"   FAILED: {exc}")

    print(f"\nDone. Recorded {made}, already had {skipped}, failed {failed} (of {len(clips)}).")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))

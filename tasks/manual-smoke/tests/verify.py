from pathlib import Path
path = Path("/app/greeting.txt")
passed = path.is_file() and path.read_bytes() == b"Hello, Harbor!\n"
out = Path("/logs/verifier")
out.mkdir(parents=True, exist_ok=True)
(out / "reward.txt").write_text("1.0\n" if passed else "0.0\n")

import json
import os
import sys

sys.path.insert(0, r"C:\ai-server\hermes")
from agent.context_compressor import ContextCompressor


def load_freelm_key() -> str:
    env_path = r"C:\ai-server\secrets\.env"
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                if line.startswith("FREELM_SERVER_KEY="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except Exception:
        pass
    return os.environ.get("FREELM_SERVER_KEY", "")


def main() -> int:
    raw = sys.stdin.read().lstrip("\ufeff").strip()
    if not raw:
        print("[]")
        return 0
    payload = json.loads(raw)
    messages = payload if isinstance(payload, list) else payload.get("messages", [])
    focus = None if isinstance(payload, list) else payload.get("focus")
    protect_last = 2 if isinstance(payload, list) else int(payload.get("protect_last_n", 2))

    if len(messages) <= 3:
        print(json.dumps(messages, ensure_ascii=False))
        return 0

    freelm_key = load_freelm_key()
    attempts = [
        {
            "model": "qwen2.5:1.5b",
            "base_url": "http://127.0.0.1:11435/v1",
            "api_key": "ollama-avell",
            "ctx": 16384,
        }
    ]
    if freelm_key:
        attempts.append({
            "model": "fast",
            "base_url": "http://127.0.0.1:4000/v1",
            "api_key": freelm_key,
            "ctx": 131072,
        })

    for att in attempts:
        try:
            comp = ContextCompressor(
                model=att["model"],
                base_url=att["base_url"],
                api_key=att["api_key"],
                protect_first_n=1,
                protect_last_n=protect_last,
                summary_target_ratio=0.25,
                quiet_mode=True,
                config_context_length=att["ctx"],
                provider="custom",
            )
            out = comp.compress(messages, focus_topic=focus, force=True, bypass_cooldown=True)
            if isinstance(out, list) and len(out) > 0:
                print(json.dumps(out, ensure_ascii=False))
                return 0
        except Exception:
            continue

    print(json.dumps(messages[-4:], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

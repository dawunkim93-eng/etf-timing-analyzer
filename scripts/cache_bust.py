"""정적 파일 캐시 무효화.

`index.html` 이 `app.js?v=1` 처럼 고정 버전 문자열을 쓰면 브라우저가
영구 캐시한다. 그래서 파일을 고쳐도 사용자는 옛 버전을 계속 본다
(실제로 이 프로젝트에서 그랬다).

고정 문자열 대신 **내용 해시**를 넣는다. 파일이 바뀌면 쿼리가 바뀌고
브라우저가 새로 받는다. 파일이 안 바뀌면 URL 이 같아서 캐시를 쓴다.

이제 프런트엔드는 여러 파일(js/*.js)로 나뉘어 있다. index.html 의
script/link 태그를 전부 훑어 각 파일의 해시로 갱신한다.

用法:
    python scripts/cache_bust.py
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def targets() -> list[str]:
    out = ["styles.css"]
    js_dir = ROOT / "js"
    if js_dir.exists():
        out.extend(
            str(p.relative_to(ROOT)).replace("\\", "/")
            for p in sorted(js_dir.rglob("*.js"))
        )
    return out


def main() -> None:
    html = HTML.read_text(encoding="utf-8")
    original = html

    for name in targets():
        path = ROOT / name
        if not path.exists():
            print(f"  ! {name} 없음 — 건너뜀")
            continue
        h = file_hash(path)
        # src="js/core.js?v=..." 또는 href="styles.css?v=..." 를 새 해시로
        pattern = re.compile(
            rf'((?:src|href)="{re.escape(name)})(?:\?v=[^"]*)?(")'
        )
        html, n = pattern.subn(rf"\1?v={h}\2", html)
        print(f"  {name} → v={h} ({n}곳)")

    if html != original:
        HTML.write_text(html, encoding="utf-8")
        print("  index.html 갱신")
    else:
        print("  변화 없음")


if __name__ == "__main__":
    main()

#!/bin/zsh
# 두 번 누르면 이 맥에서만 접속되는 주소로 앱을 연다. 창을 닫으면 꺼진다.
cd "$(dirname "$0")/docs" || exit 1
(sleep 1; open "http://localhost:8787/") &
exec python3 -m http.server 8787 --bind 127.0.0.1

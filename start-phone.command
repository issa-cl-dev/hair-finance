#!/bin/bash
# Hair Finance: запуск для проверки на телефоне (macOS, двойной клик). Нужен Node.js.
cd "$(dirname "$0")"
( sleep 1 && open "http://localhost:5173" ) &
node server.js --phone

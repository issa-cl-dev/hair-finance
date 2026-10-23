#!/bin/bash
# Hair Finance: запуск одним двойным кликом (macOS). Нужен установленный Node.js.
cd "$(dirname "$0")"
( sleep 1 && open "http://localhost:5173" ) &
node server.js

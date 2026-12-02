#!/bin/bash
cd "$(dirname "$0")"
if [ -x ".venv/bin/python" ]; then
  exec .venv/bin/python desktop/app.py
else
  exec python3 desktop/app.py
fi

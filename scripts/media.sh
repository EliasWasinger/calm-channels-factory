#!/usr/bin/env bash
# Downloads photos, music, clips and voices from the release "media": media.tar.gz first, then the smaller voice-*.tar.gz added later.
set -euo pipefail
gh release download media --pattern '*.tar.gz' --dir /tmp/media-release --clobber
tar xzf /tmp/media-release/media.tar.gz
for f in /tmp/media-release/voice-*.tar.gz; do [ -e "$f" ] && tar xzf "$f"; done
true

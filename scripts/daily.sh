#!/usr/bin/env bash
# Automatic run: checks the uploaded videos, then produces and uploads until every release time ahead is filled.
# A video that fails is counted and skipped; the run ends in error so that retry.yml starts it again.
set -uo pipefail
bad=0; ready=0
node scripts/publish.mjs check || bad=1
for _ in 1 2 3 4 5 6 7 8; do
  read -r EP F L <<<"$(node scripts/publish.mjs due)" || true
  [ -n "${EP:-}" ] || break
  id="$EP-$L-$F"; echo "== $id"
  if [ $ready = 0 ]; then
    { sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg fonts-noto-core; } > /dev/null && npm ci --ignore-scripts \
      && gh release download media --pattern media.tar.gz --dir /tmp --clobber && tar xzf /tmp/media.tar.gz || { echo "::error::the tools or the media could not be prepared"; bad=1; break; }
    ready=1
  fi
  # The renderer does not need the YouTube keys.
  if ! env -u YOUTUBE_CLIENT_ID -u YOUTUBE_CLIENT_SECRET -u YOUTUBE_REFRESH_TOKEN node cloud.mjs "$EP" "$F" "$L"; then
    node scripts/publish.mjs fail "$id" "production or its checks failed"; bad=1; continue
  fi
  # An upload error is about the channel (limit, key, network), not about this video: stop here and try again later.
  node scripts/publish.mjs next --slot --id="$id" || { bad=1; break; }
done
node scripts/publish.mjs status || bad=1
exit $bad

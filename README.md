# calm-channels
Video templates for a gentle exercise + meditation + sleep channel. Everything is drawn and synthesised in code.
- `node render.mjs stills|video|thumb <episode> [16x9|9x16] [t1,t2]` writes to `out/`. `video` records in real time on a local Chrome.
- `channels/`: move (3D figure), breathe (guided breathing), sleep (rain, fire, ocean, space), brand (banner, avatar).
- `cloud.mjs`: full production of one episode on a cloud runner (frames + ffmpeg): 16:9 video with a Spanish audio track on the same timeline, 9:16 per language, subtitles, thumbnails and a quality gate.
- `scripts/publish.mjs`: YouTube queue (`data/queue.json`), titles and descriptions (`data/meta.json`), subtitles, playlists, `docs/status.json` for the shared daily report. Private by default; it refuses to upload to any other channel.
- `.github/workflows/produce.yml`: produce, and upload only when asked. The schedule is off until the owner approves publishing.
- `docs/CHANNEL-SETUP.md`: names, texts and settings for the channel. `brand/`: banner and avatar.

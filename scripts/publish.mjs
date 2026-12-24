// Uploads produced files to YouTube and keeps data/queue.json and docs/status.json (read by the shared daily report).
//   node scripts/publish.mjs plan              -> validates metadata and files, uploads nothing
//   node scripts/publish.mjs next [--count=1]  -> uploads the next pending items whose files exist in out/<episode>/
//   node scripts/publish.mjs due               -> prints episode, format and language to produce next, or nothing when today's pace is used up
//   node scripts/publish.mjs status            -> rewrites docs/status.json
//   node scripts/publish.mjs relabel           -> rewrites the text of published videos and removes what is in the other language
// One post, one language (owner's rule, 2026-12-24): title, description, tags, playlist and subtitles match the voice. No translations.
// Privacy comes from YOUTUBE_PRIVACY (default private). Nothing secret is printed.
import fs from "node:fs";
import { API, call, uploadVideo, setThumbnail, addToPlaylist, insertCaption, bestEffort, hasCredentials } from "./lib/youtube.mjs";
const cmd = process.argv[2] || "plan", arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || "").split("=")[1] || d;
const Q = JSON.parse(fs.readFileSync("data/queue.json", "utf8")), META = JSON.parse(fs.readFileSync("data/meta.json", "utf8")), privacy = process.env.YOUTUBE_PRIVACY || "private";
if (!["private", "unlisted", "public"].includes(privacy)) throw new Error("bad YOUTUBE_PRIVACY");
const save = () => fs.writeFileSync("data/queue.json", JSON.stringify(Q, null, 1));
const file = (i) => `out/${i.episode}/${i.episode}-${i.lang}-${i.format}`, recent = () => Q.items.filter((i) => i.uploaded_at && Date.now() - Date.parse(i.uploaded_at) < 24 * 3.6e6);
// The daily pace counts UTC calendar days: a rolling 24 h window would skip slots when the schedule drifts by minutes.
const today = () => Q.items.filter((i) => i.uploaded_at?.slice(0, 10) === new Date().toISOString().slice(0, 10));
const pending = () => Q.items.filter((i) => i.state === "pending");
const FOOT = { en: "\n\nNew here? Gentle movement by day, calm and sleep by night. Subscribe for more.\n\nImages, music and voice are made with AI. This is general information, not medical advice.",
               es: "\n\n¿Es tu primera vez? Movimiento suave de día, calma y sueño de noche. Suscríbete para ver más.\n\nLas imágenes, la música y la voz están hechas con IA. Es información general, no es consejo médico." };

const CODE = { en: "en", es: "es-419" }, NAME = { en: "English", es: "Español" };
const PLAYLIST = { move: { en: "Move · Gentle Exercise 60+", es: "Muévete · Ejercicio suave 60+" }, meditate: { en: "Meditate · Simple Breathing", es: "Medita · Respiración simple" },
                   sleep: { en: "Sleep · Rain, Fire, Sea and Stars", es: "Duerme · Lluvia, fuego, mar y estrellas" } };
export function body(i) {
  const m = META[i.episode]; if (!m) throw new Error(`no metadata for ${i.episode}`);
  const short = i.format === "9x16";
  const pack = (lg) => ({ title: m[lg].title + (short && m[lg].title.length <= 92 ? " #Shorts" : ""), description: m[lg].description + FOOT[lg] });
  const a = pack(i.lang), tags = m[i.lang].tags, playlist = PLAYLIST[m.playlist]?.[i.lang];
  if (!tags?.length || !playlist) throw new Error(`no ${i.lang} tags or playlist for ${i.episode}`);
  const p = a, mixed = i.lang === "en" ? /[áéíóúñ¿¡]/i : /\b(the|and|with|your|for|guided|sleep|breath|images|voice)\b/i;
  if (mixed.test([p.title, p.description, playlist, ...tags].join(" "))) throw new Error(`mixed languages in ${i.id}`);
  if (p.title.length > 100 || p.description.length > 4900 || /[<>]/.test(p.title + p.description)) throw new Error(`bad title or description: ${p.title}`);
  // The channel must not present itself as a health expert or promise results.
  if (/\b(cures?|heals?|guaranteed|doctor approved|cura|sana|garantizado)\b/i.test(a.title + a.description)) throw new Error(`health claim in ${i.id}`);
  return { snippet: { ...a, tags, categoryId: m.category, defaultLanguage: CODE[i.lang], defaultAudioLanguage: CODE[i.lang] },
           status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: true, license: "youtube", embeddable: true, publicStatsViewable: true },
           playlist };
}
async function status() {
  let stats = null;
  if (hasCredentials()) stats = await bestEffort(async () => (await call("GET", `${API}/channels?part=statistics&mine=true`, null, "channels.list")).items[0]?.statistics, "channel statistics");
  const p = pending(), url = (i) => `https://youtu.be/${i.video_id}`;
  fs.mkdirSync("docs", { recursive: true });
  fs.writeFileSync("docs/status.json", JSON.stringify({ channel: Q.settings.channel_title, updated: new Date().toISOString(), launched: Q.items.some((i) => i.video_id),
    stats, published_today: recent().map((i) => ({ title: i.title, url: url(i), privacy: i.privacy, format: i.format === "9x16" ? "short" : "long" })),
    minutes: fs.existsSync("out/minutes.json") ? JSON.parse(fs.readFileSync("out/minutes.json", "utf8")) : undefined, pending: { long: p.filter((i) => i.format === "16x9").length, short: p.filter((i) => i.format === "9x16").length }, uploaded_total: Q.items.filter((i) => i.video_id).length,
    notes: Q.items.filter((i) => i.error && i.state === "pending").map((i) => `${i.id} failed: ${i.error}`) }, null, 1) + "\n");
}
if (cmd === "due") { const n = pending()[0], last = Math.max(0, ...Q.items.map((i) => Date.parse(i.uploaded_at) || 0)), gap = (Q.settings.min_gap_hours || 0) * 3.6e6; if (n && today().length < Q.settings.max_per_day && Date.now() - last >= gap) console.log(n.episode, n.format, n.lang); }
else if (cmd === "plan") { for (const i of Q.items.filter((i) => i.state !== "uploaded")) { const b = body(i); console.log(`${fs.existsSync(file(i) + ".mp4") ? "ready " : "render"} ${i.id} | ${b.snippet.title} | ${b.playlist}`); } }
else if (cmd === "status") await status();
else if (cmd === "relabel") for (const i of Q.items.filter((i) => i.video_id)) {
  const b = body(i), one = `${API}/videos?part=snippet,localizations&id=${i.video_id}`, list = `${API}/captions?part=snippet&videoId=${i.video_id}`;
  await call("PUT", `${API}/videos?part=snippet,localizations`, { id: i.video_id, snippet: b.snippet, localizations: { [CODE[i.lang]]: { title: b.snippet.title, description: b.snippet.description } } }, "videos.update"); // an empty list is ignored by YouTube
  await new Promise((r) => setTimeout(r, 8000));
  for (const c of (await call("GET", list, null, "captions.list")).items) if (c.snippet.trackKind !== "asr" && c.snippet.language.slice(0, 2) !== i.lang) await call("DELETE", `${API}/captions?id=${c.id}`, null, "captions.delete");
  const v = (await call("GET", one, null, "videos.list")).items[0], subs = (await call("GET", list, null, "captions.list")).items.map((c) => c.snippet.language);
  console.log(i.id, "|", v.snippet.title, "| tags", v.snippet.tags?.join(", "), "| text languages", Object.keys(v.localizations || {}).join(",") || "own only", "| subtitles", subs.join(","));
  if (Object.keys(v.localizations || {}).some((k) => k.slice(0, 2) !== i.lang)) { console.log(`${i.id} still has a translation`); process.exitCode = 1; }
}
else if (cmd === "next") {
  if (!hasCredentials()) throw new Error("YouTube secrets are missing: run scripts/get_youtube_token.mjs first");
  const ch = (await call("GET", `${API}/channels?part=snippet&mine=true`, null, "channels.list")).items?.[0]?.snippet?.title;
  if (ch !== Q.settings.channel_title) throw new Error(`the token belongs to "${ch}", expected "${Q.settings.channel_title}": nothing was uploaded`);
  const room = Q.settings.max_per_day - today().length, todo = pending().filter((i) => fs.existsSync(file(i) + ".mp4")).slice(0, Math.min(room, +arg("count", 1)));
  if (!todo.length) console.log(room <= 0 ? "today's pace is used up" : "no produced file for a pending item");
  try { for (const i of todo) {
    const b = body(i); try { i.video_id = await uploadVideo(file(i) + ".mp4", b.snippet, b.status); } catch (e) { i.error = e.message.slice(0, 200); throw e; }
    Object.assign(i, { state: "uploaded", uploaded_at: new Date().toISOString(), privacy, title: b.snippet.title }); delete i.error; save(); // saved first: a later failure never uploads twice
    console.log(`uploaded ${i.id}: https://youtu.be/${i.video_id} (${privacy})`);
    await bestEffort(() => insertCaption(i.video_id, CODE[i.lang], NAME[i.lang], `${file(i)}.${i.lang}.srt`), "subtitles");
    if (i.format === "16x9") await bestEffort(() => setThumbnail(i.video_id, `out/${i.episode}/${i.episode}-${i.lang}-thumb.jpg`), "thumbnail");
    await bestEffort(() => addToPlaylist(i.video_id, b.playlist, privacy === "public" ? "public" : "private"), "playlist");
  } } finally { save(); await status(); }
} else throw new Error(`unknown command ${cmd}`);

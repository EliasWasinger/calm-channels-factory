// Uploads produced files to YouTube and keeps data/queue.json and docs/status.json (read by the shared daily report).
//   node scripts/publish.mjs plan              -> validates metadata and files, uploads nothing
//   node scripts/publish.mjs next [--count=1]  -> uploads the next pending items whose files exist in out/<episode>/
//   node scripts/publish.mjs due               -> prints episode, format and language to produce next, or nothing when today's pace is used up
//   node scripts/publish.mjs status            -> rewrites docs/status.json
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

export function body(i) {
  const m = META[i.episode]; if (!m) throw new Error(`no metadata for ${i.episode}`);
  const other = i.lang === "en" ? "es" : "en", short = i.format === "9x16";
  const pack = (lg) => ({ title: m[lg].title + (short && m[lg].title.length <= 92 ? " #Shorts" : ""), description: m[lg].description + FOOT[lg] });
  const a = pack(i.lang), code = { en: "en", es: "es-419" };
  for (const p of [a, pack(other)]) if (p.title.length > 100 || p.description.length > 4900 || /[<>]/.test(p.title + p.description)) throw new Error(`bad title or description: ${p.title}`);
  // The channel must not present itself as a health expert or promise results.
  if (/\b(cures?|heals?|guaranteed|doctor approved|cura|sana|garantizado)\b/i.test(a.title + a.description)) throw new Error(`health claim in ${i.id}`);
  return { snippet: { ...a, tags: m.tags, categoryId: m.category, defaultLanguage: code[i.lang], defaultAudioLanguage: code[i.lang] },
           status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: true, license: "youtube", embeddable: true, publicStatsViewable: true },
           localizations: { [code[other]]: pack(other) }, playlist: m.playlist + (i.lang === "es" ? " (Español)" : "") };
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
if (cmd === "due") { const n = pending()[0]; if (n && today().length < Q.settings.max_per_day) console.log(n.episode, n.format, n.lang); }
else if (cmd === "plan") { for (const i of Q.items.filter((i) => i.state !== "uploaded")) { const b = body(i); console.log(`${fs.existsSync(file(i) + ".mp4") ? "ready " : "render"} ${i.id} | ${b.snippet.title} | ${b.playlist}`); } }
else if (cmd === "status") await status();
else if (cmd === "next") {
  if (!hasCredentials()) throw new Error("YouTube secrets are missing: run scripts/get_youtube_token.mjs first");
  const ch = (await call("GET", `${API}/channels?part=snippet&mine=true`, null, "channels.list")).items?.[0]?.snippet?.title;
  if (ch !== Q.settings.channel_title) throw new Error(`the token belongs to "${ch}", expected "${Q.settings.channel_title}": nothing was uploaded`);
  const room = Q.settings.max_per_day - today().length, todo = pending().filter((i) => fs.existsSync(file(i) + ".mp4")).slice(0, Math.min(room, +arg("count", 1)));
  if (!todo.length) console.log(room <= 0 ? "today's pace is used up" : "no produced file for a pending item");
  try { for (const i of todo) {
    const b = body(i); try { i.video_id = await uploadVideo(file(i) + ".mp4", b.snippet, b.status, b.localizations); } catch (e) { i.error = e.message.slice(0, 200); throw e; }
    Object.assign(i, { state: "uploaded", uploaded_at: new Date().toISOString(), privacy, title: b.snippet.title }); delete i.error; save(); // saved first: a later failure never uploads twice
    console.log(`uploaded ${i.id}: https://youtu.be/${i.video_id} (${privacy})`);
    for (const [lg, code, name] of [["en", "en", "English"], ["es", "es-419", "Español"]]) await bestEffort(() => insertCaption(i.video_id, code, name, `${file(i)}.${lg}.srt`), `${name} subtitles`);
    if (i.format === "16x9") await bestEffort(() => setThumbnail(i.video_id, `out/${i.episode}/${i.episode}-${i.lang}-thumb.jpg`), "thumbnail");
    await bestEffort(() => addToPlaylist(i.video_id, b.playlist, privacy === "public" ? "public" : "private"), "playlist");
  } } finally { save(); await status(); }
} else throw new Error(`unknown command ${cmd}`);

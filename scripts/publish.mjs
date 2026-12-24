// Uploads produced files to YouTube and keeps data/queue.json and docs/status.json (read by the shared daily report).
//   node scripts/publish.mjs plan              -> validates metadata and files, uploads nothing
//   node scripts/publish.mjs next [--id=x] [--slot]  -> uploads the next pending item (or that one) whose file exists; --slot = private until the next free release time
//   node scripts/publish.mjs check             -> looks at the uploaded videos on YouTube: queues broken ones again, releases late ones, notes the rest
//   node scripts/publish.mjs fail <id> <why>   -> counts a failed production; after 3 the item waits for a person and the queue goes on
//   node scripts/publish.mjs due               -> prints episode, format and language to produce next, or nothing when every release time ahead is filled
//   node scripts/publish.mjs thumbs            -> sets the thumbnails that failed, for the videos whose picture exists in out/<episode>/
//   node scripts/publish.mjs status            -> rewrites docs/status.json
//   node scripts/publish.mjs relabel           -> rewrites the text of published videos and removes what is in the other language
// One post, one language (owner's rule, 2026-12-24): title, description, tags, playlist and subtitles match the voice. No translations.
// Privacy comes from YOUTUBE_PRIVACY (default private). Nothing secret is printed.
import fs from "node:fs";
import { freeSlots, liveAt, findLost, checkVideos } from "./lib/keeper.mjs";
import { API, call, uploadVideo, setVideoPrivacy, setThumbnail, addToPlaylist, insertCaption, bestEffort, hasCredentials } from "./lib/youtube.mjs";
const cmd = process.argv[2] || "plan", arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || "").split("=")[1] || d;
const Q = JSON.parse(fs.readFileSync("data/queue.json", "utf8")), META = JSON.parse(fs.readFileSync("data/meta.json", "utf8")), privacy = process.env.YOUTUBE_PRIVACY || "private";
if (!["private", "unlisted", "public"].includes(privacy)) throw new Error("bad YOUTUBE_PRIVACY");
const save = () => fs.writeFileSync("data/queue.json", JSON.stringify(Q, null, 1));
const file = (i) => `out/${i.episode}/${i.episode}-${i.lang}-${i.format}`, recent = () => Q.items.filter((i) => i.video_id && liveAt(i) <= Date.now() && Date.now() - liveAt(i) < 24 * 3.6e6);
// Items that failed less come first, so a broken one never blocks the queue; after 3 failures it waits for a person.
const thumbFile = (i) => `out/${i.episode}/${i.episode}-${i.lang}-thumb.jpg`;
const pending = () => Q.items.filter((i) => i.state === "pending" && (i.fails || 0) < 3).sort((a, b) => (a.fails || 0) - (b.fails || 0));
// Every release time is used while there is stock; with less than low_stock items only the first two, so the channel does not run dry.
const slots = () => freeSlots(Q.settings.slots.slice(0, pending().length < Q.settings.low_stock ? 2 : undefined), Q.items.map((i) => i.publish_at), Q.settings.hours_ahead);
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
    scheduled_next: Q.items.filter((i) => i.video_id && liveAt(i) > Date.now()).sort((a, b) => liveAt(a) - liveAt(b)).map((i) => ({ title: i.title, url: url(i), publish_at: i.publish_at })),
    minutes: fs.existsSync("out/minutes.json") ? JSON.parse(fs.readFileSync("out/minutes.json", "utf8")) : undefined, pending: { long: p.filter((i) => i.format === "16x9").length, short: p.filter((i) => i.format === "9x16").length }, uploaded_total: Q.items.filter((i) => i.video_id).length,
    notes: [...Q.items.filter((i) => i.error && i.state === "pending").map((i) => `${i.id} failed${i.fails >= 3 ? " 3 times and waits for a person" : ""}: ${i.error}`), ...(Q.problems || [])] }, null, 1) + "\n");
}
if (cmd === "due") { const n = pending()[0]; if (n && slots().length) console.log(n.episode, n.format, n.lang); }
else if (cmd === "fail") { const i = Q.items.find((x) => x.id === process.argv[3]); i.fails = (i.fails || 0) + 1; i.error = process.argv[4] || "production failed"; save(); console.log(`${i.id} failed ${i.fails} time(s)`); }
else if (cmd === "check") {
  Q.problems = [];
  for (const { item: i, act, why } of await checkVideos(Q.items)) {
    if (act === "early") { console.log(`${i.id}: ${why}; its release time ${i.publish_at} is free again`); i.publish_at = new Date().toISOString(); continue; }
    const again = act === "again" && (i.redo || 0) < 2;
    if (again) { i.old_ids = [...(i.old_ids || []), i.video_id]; Object.assign(i, { state: "pending", redo: (i.redo || 0) + 1 }); for (const k of ["video_id", "uploaded_at", "publish_at"]) delete i[k]; }
    if (act === "release") await setVideoPrivacy(i.video_id, "public");
    Q.problems.push(`${i.title || i.id}: ${why}${again ? "; failed video, uploading it again" : act === "release" ? "; made public now" : " (missing action: check it in YouTube Studio)"}`);
  }
  save(); console.log(Q.problems.join("\n") || "every uploaded video is fine");
}
else if (cmd === "plan") { for (const i of Q.items.filter((i) => i.state !== "uploaded")) { const b = body(i); console.log(`${fs.existsSync(file(i) + ".mp4") ? "ready " : "render"} ${i.id} | ${b.snippet.title} | ${b.playlist}`); } }
else if (cmd === "status") await status();
else if (cmd === "thumbs") { for (const i of Q.items.filter((i) => i.video_id && i.format === "16x9" && !i.thumb)) {
  if (!fs.existsSync(thumbFile(i))) { console.log(`${i.id}: no picture here`); process.exitCode = 1; continue; }
  await setThumbnail(i.video_id, thumbFile(i)); i.thumb = true; save(); console.log(`${i.id}: thumbnail set on ${i.video_id}`);
} }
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
  const slot = process.argv.includes("--slot"), when = slot ? slots() : [], todo = (arg("id") ? pending().filter((i) => i.id === arg("id")) : pending()).filter((i) => fs.existsSync(file(i) + ".mp4")).slice(0, slot ? Math.min(1, when.length) : +arg("count", 1));
  if (!todo.length) console.log("no free release time, or no produced file for a pending item");
  try { for (const i of todo) {
    const b = body(i); if (slot) Object.assign(b.status, { privacyStatus: "private", publishAt: when[0] });
    try { const lost = await findLost(b.snippet.title, Q.items.flatMap((x) => [x.video_id, ...(x.old_ids || [])])); if (lost) console.log(`already on the channel: ${lost}`); i.video_id = lost || await uploadVideo(file(i) + ".mp4", b.snippet, b.status);
      if (lost && slot) await call("PUT", `${API}/videos?part=status`, { id: lost, status: b.status }, "videos.update"); } catch (e) { i.error = e.message.slice(0, 200); throw e; }
    Object.assign(i, { state: "uploaded", uploaded_at: new Date().toISOString(), privacy: slot ? "public" : privacy, title: b.snippet.title, ...(slot ? { publish_at: when[0] } : {}) }); delete i.error; delete i.fails; save(); // saved first: a later failure never uploads twice
    console.log(`uploaded ${i.id}: https://youtu.be/${i.video_id} (${slot ? "public at " + when[0] : privacy})`);
    await bestEffort(() => insertCaption(i.video_id, CODE[i.lang], NAME[i.lang], `${file(i)}.${i.lang}.srt`), "subtitles");
    if (i.format === "16x9") { if (await bestEffort(() => setThumbnail(i.video_id, thumbFile(i)).then(() => true), "thumbnail")) i.thumb = true; }
    await bestEffort(() => addToPlaylist(i.video_id, b.playlist, privacy === "public" ? "public" : "private"), "playlist");
  } } finally { save(); await status(); }
} else throw new Error(`unknown command ${cmd}`);

// Keeps a channel publishing by itself (same file in calm-channels-factory and trivia-quiz-factory).
// - Videos are uploaded ahead as private with publishAt, so YouTube releases them on time even when GitHub starts a run hours late.
// - Every run looks at the uploaded videos and says which ones have to be uploaded again.
import { API, call } from "./youtube.mjs";
const HOUR = 3.6e6, DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Free release times ("HH:MM" UTC, or "Tue 15:00" for one day of the week) from half an hour from now until `hours` ahead. `taken` = release times already in use.
export function freeSlots(slots, taken, hours = 30, now = Date.now()) {
  const used = new Set(taken.filter(Boolean).map((t) => new Date(t).toISOString())), out = [];
  for (let d = 0; d <= Math.ceil(hours / 24); d++) for (const s of slots) {
    const t = new Date(`${new Date(now + d * 24 * HOUR).toISOString().slice(0, 10)}T${s.slice(-5)}:00.000Z`);
    if (s.length > 5 && s.slice(0, 3) !== DAYS[t.getUTCDay()]) continue;
    if (t - now >= 0.5 * HOUR && t - now <= hours * HOUR && !used.has(t.toISOString())) out.push(t.toISOString());
  }
  return out.sort();
}
export const liveAt = (i) => Date.parse(i.publish_at || i.uploaded_at) || 0;

// A run can die after the upload and before the queue is saved. The channel then holds a video the queue does not know:
// same title, uploaded in the last 48 hours. It is taken over instead of being uploaded twice.
export async function findLost(title, knownIds) {
  const ch = (await call("GET", `${API}/channels?part=contentDetails&mine=true`, null, "channels.list")).items[0];
  let items = [];
  try { items = (await call("GET", `${API}/playlistItems?part=snippet&maxResults=50&playlistId=${ch.contentDetails.relatedPlaylists.uploads}`, null, "uploads list")).items; }
  catch (e) { if (!/HTTP 404/.test(e.message)) throw e; } // a channel without videos has no list yet
  const v = items.find((x) => x.snippet.title === title && !knownIds.includes(x.snippet.resourceId.videoId) && Date.now() - Date.parse(x.snippet.publishedAt) < 48 * HOUR);
  return v?.snippet.resourceId.videoId || null;
}

// What to do with one video, from the answer of videos.list (undefined = YouTube does not return it).
//   again = upload it once more; release = its time passed and it is still private;
//   early = a person made it public before its time, so that release time is free again; tell = only a person can decide.
export function judge(item, v, now = Date.now()) {
  if (!v) return { act: "tell", why: "missing on YouTube (deleted or removed)" };
  const s = v.status, why = s.failureReason || s.rejectionReason || "";
  if (s.uploadStatus === "failed") return { act: "again", why: `YouTube could not process it (${why || "unknown"})` };
  if (s.uploadStatus === "uploaded" && now - Date.parse(item.uploaded_at) > 12 * HOUR) return { act: "again", why: "still not processed after 12 hours" };
  if (s.uploadStatus === "rejected" || s.uploadStatus === "deleted") return { act: "tell", why: `${s.uploadStatus} by YouTube (${why || "unknown"})` };
  // publishAt disappears when a person makes the video private: then it stays private.
  if (s.privacyStatus === "private" && s.publishAt && now - Date.parse(s.publishAt) > HOUR) return { act: "release", why: "its release time passed and it was still private" };
  const blocked = v.contentDetails?.regionRestriction?.blocked?.length;
  return blocked ? { act: "tell", why: `blocked in ${blocked} countries` } : s.privacyStatus === "public" && Date.parse(item.publish_at) > now ? { act: "early", why: "made public by hand before its time" } : { act: "ok" };
}
// Checks the newest videos. Returns [{ item, act, why }] for the ones that are not fine.
export async function checkVideos(items) {
  const last = items.filter((i) => i.video_id).sort((a, b) => liveAt(b) - liveAt(a)).slice(0, 100), seen = new Map();
  for (let k = 0; k < last.length; k += 50)
    for (const v of (await call("GET", `${API}/videos?part=status,contentDetails&id=${last.slice(k, k + 50).map((i) => i.video_id).join(",")}`, null, "videos.list")).items) seen.set(v.id, v);
  return last.map((item) => ({ item, ...judge(item, seen.get(item.video_id)) })).filter((r) => r.act !== "ok");
}

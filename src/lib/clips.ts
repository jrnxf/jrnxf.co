import { PROJECTS } from "@/components/projects";

// Every project clip, held in memory so a pick shows its first frame at once. Each clip is fetched whole into a
// blob (all of them come to about 1.2 MB) and gets its own muted, off-screen video. A shared video that swaps its
// src waits on the network at each pick, and the monitor would show an empty screen meanwhile. A blob also
// loads on iOS Safari, which ignores preload="auto" for a network src.
//
// The clips live in src/clips, so Vite hashes their names under /assets/, which the site caches for a year.
const URLS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("../clips/*.mp4", { eager: true, query: "?url", import: "default" }),
  ).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, -".mp4".length), url]),
);
const videos = new Map<string, HTMLVideoElement>();

function video(clip: string) {
  let v = videos.get(clip);
  if (v) return v;
  const src = URLS[clip];
  if (!src) throw new Error(`no clip src/clips/${clip}.mp4`);
  v = document.createElement("video");
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = "auto";
  v.setAttribute("aria-hidden", "true");
  v.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.append(v);
  videos.set(clip, v);
  fetch(src)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${src}: ${r.status}`))))
    .then((b) => {
      v.src = URL.createObjectURL(b);
    })
    .catch(() => {
      v.src = src; // the network src still works, only slower
    });
  return v;
}

// starts every clip loading, the given one first
export function preloadClips(first?: string) {
  if (first) video(first);
  for (const p of PROJECTS) if (p.clip) video(p.clip);
}

// plays the clip from its start and pauses the others. Each paused clip goes back to its start at once, so its
// first frame is decoded and ready the next time it is picked.
export function playClip(clip: string | null) {
  for (const [name, v] of videos)
    if (name !== clip && !v.paused) {
      v.pause();
      v.currentTime = 0;
    }
  if (!clip) return null;
  const v = video(clip);
  if (v.paused) void v.play().catch(() => {});
  return v;
}

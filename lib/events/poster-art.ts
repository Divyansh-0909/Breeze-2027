const names = ["breaking", "cypher", "graffiti", "showcase", "finals", "beat"] as const;

const demoArt: Record<string, (typeof names)[number]> = {
  "test dance competition": "breaking",
  "test music festival": "cypher",
  "test drama performance": "showcase",
  "test hackathon 2025": "graffiti",
  "test robotics competition": "finals",
  "test ai workshop": "beat",
};

const posterPath = (name: string) => "/posters/india/" + name + ".webp";

export const indiaArchivePosters = [...names, "jam", "openmic", "archive-cypher-india"].map(posterPath);

export function fallbackEventPoster(event: { id: string; event_name: string }) {
  let hash = 0;
  for (const char of event.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return posterPath(demoArt[event.event_name.trim().toLowerCase()] ?? names[hash % names.length]);
}

export function storedEventPoster(value: string | null) {
  const url = value?.trim();
  if (!url) return null;
  if (/^[\w.-]+(?:\/[\w.% -]+)*\.(?:webp|png|jpe?g|avif)$/i.test(url) && !url.includes("..")) {
    return "https://media.breezesnu.com/" + url;
  }
  if (/^\/(?![/\\])/.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && !["via.placeholder.com", "placehold.co", "placeholder.com"].includes(parsed.hostname)) {
      return url;
    }
  } catch { /* malformed URL */ }
  return null;
}

export function eventPoster(event: { id: string; event_name: string; image_url: string | null }) {
  return storedEventPoster(event.image_url) ?? fallbackEventPoster(event);
}


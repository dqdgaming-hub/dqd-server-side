/** Uploaded images are served by the API at /api/files/<id>, with smaller copies at …/thumb (320 px wide)
 * and …/medium (800 px). Older images without copies still work: the API then sends the full image. */
const FILE_URL = /\/api\/files\/[0-9a-f-]{36}$/i;

export const isFileUrl = (url) => typeof url === "string" && FILE_URL.test(url);

/** URL of a smaller copy ("thumb" | "medium"); any other URL is returned unchanged. */
export const fileVariant = (url, size) => (isFileUrl(url) ? `${url}/${size}` : url);

/** srcset for an uploaded image so the browser downloads only the size it needs (undefined for other URLs). */
export const fileSrcSet = (url) => (isFileUrl(url) ? `${url}/thumb 320w, ${url}/medium 800w, ${url} 1600w` : undefined);

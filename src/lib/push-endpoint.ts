const PROVIDERS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);

export function trustedPushEndpoint(endpoint: string): URL | null {
  if (endpoint.length > 1000 || Array.from(endpoint).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || /\s/u.test(char))) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
    const host = url.hostname;
    const trusted = PROVIDERS.has(host) || host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com");
    return trusted ? url : null;
  } catch {
    return null;
  }
}

const serverOrigin = import.meta.env.VITE_SERVER_URL?.replace(/\/+$/, '');

export function serverApiUrl(path: string): string {
  return `${serverOrigin ?? ''}${path.startsWith('/') ? path : `/${path}`}`;
}

export function serverWebSocketUrl(): string {
  if (!serverOrigin) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  const url = new URL(serverOrigin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = '';
  url.hash = '';
  return url.toString();
}

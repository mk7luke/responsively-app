/**
 * Rewrites a Content-Security-Policy header so the BrowserSync client can be
 * loaded into the previewed page.
 *
 * Extracted as a pure function so it can be unit tested — the surrounding
 * session wiring needs a real Electron runtime and is covered by e2e instead.
 */
// eslint-disable-next-line import/prefer-default-export
export const applyBrowserSyncCsp = (cspHeader: string, bsHost: string): string => {
  let header = cspHeader;

  header = header.replace('default-src', `default-src ${bsHost}`);
  header = header.replace('script-src', `script-src ${bsHost}`);
  header = header.replace('script-src-elem', `script-src-elem ${bsHost}`);
  header = header.replace('connect-src', `connect-src ${bsHost} wss://${bsHost} ws://${bsHost}`);
  header = header.replace('child-src', `child-src ${bsHost}`);
  // Required when/if the browser-sync script is eventually relocated to a web worker
  header = header.replace('worker-src', `worker-src ${bsHost}`);

  return header;
};

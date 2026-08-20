import {applyBrowserSyncCsp} from './csp';

const BS_HOST = 'localhost:12719';

describe('applyBrowserSyncCsp', () => {
  it('allows the BrowserSync host in the directives it needs', () => {
    const header = applyBrowserSyncCsp(
      "default-src 'self'; script-src 'self'; connect-src 'self'",
      BS_HOST
    );

    expect(header).toBe(
      `default-src ${BS_HOST} 'self'; script-src ${BS_HOST} 'self'; ` +
        `connect-src ${BS_HOST} wss://${BS_HOST} ws://${BS_HOST} 'self'`
    );
  });

  it('adds websocket origins to connect-src so the client can reconnect', () => {
    const header = applyBrowserSyncCsp("connect-src 'self'", BS_HOST);

    expect(header).toContain(`wss://${BS_HOST}`);
    expect(header).toContain(`ws://${BS_HOST}`);
  });

  it('leaves a policy without the rewritten directives untouched', () => {
    const header = "img-src 'self'; font-src 'self'";

    expect(applyBrowserSyncCsp(header, BS_HOST)).toBe(header);
  });

  it('covers child-src and worker-src', () => {
    const header = applyBrowserSyncCsp("child-src 'none'; worker-src 'none'", BS_HOST);

    expect(header).toBe(`child-src ${BS_HOST} 'none'; worker-src ${BS_HOST} 'none'`);
  });
});

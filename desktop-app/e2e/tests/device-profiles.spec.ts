import {test, expect} from '../fixtures/electron-app';

/**
 * Proves the point of the feature: two panes on two profiles do not share
 * cookies or storage, while panes on the same profile still do.
 */

type WebviewInfo = {
  index: number;
  url: string;
  storagePath: string | null;
};

const getWebviewInfo = async (app: any): Promise<WebviewInfo[]> =>
  app.electronApp.evaluate(({webContents}: any) => {
    return webContents
      .getAllWebContents()
      .filter((wc: Electron.WebContents) => (wc as any).getType() === 'webview')
      .map((wc: Electron.WebContents, index: number) => ({
        index,
        url: wc.getURL(),
        // Partition sessions persist to their own directory; the default
        // session's path is the app's own userData directory.
        storagePath:
          typeof (wc.session as any).getStoragePath === 'function'
            ? (wc.session as any).getStoragePath()
            : null,
      }));
  });

const runInWebview = async (app: any, index: number, script: string) =>
  app.electronApp.evaluate(
    async ({webContents}: any, {targetIndex, code}: {targetIndex: number; code: string}) => {
      const webviews = webContents
        .getAllWebContents()
        .filter((wc: Electron.WebContents) => (wc as any).getType() === 'webview');
      return webviews[targetIndex].executeJavaScript(code);
    },
    {targetIndex: index, code: script}
  );

const createProfile = async (app: any, name: string) => {
  await app.page.locator('button[title="Profile Manager"]').click();
  await app.page.getByText('New Profile').click();
  await app.page.getByLabel('Profile Name').fill(name);
  await app.page.getByRole('button', {name: 'Add', exact: true}).click();
  await app.page.locator('button[title="Close"]').first().click();
  await app.page.waitForTimeout(500);
};

const assignSecondPaneToProfile = async (app: any, profileName: string) => {
  // Each pane's toolbar carries its own profile selector; the second pane's is
  // the second one on screen. Matched by testid rather than title, since the
  // pane's colour indicator carries a "Profile: ..." title too.
  const selectors = app.page.locator('[data-testid="device-profile-selector"]');
  await selectors.nth(1).click();
  await app.page.getByText(profileName, {exact: true}).click();
  // The webview is recreated on assignment, so wait for it to come back.
  await app.page.waitForTimeout(3000);
};

test.describe('Device profiles', () => {
  test('panes on different profiles do not share cookies or storage', async ({
    app,
    testServerUrl,
  }) => {
    await app.dismissModals();
    await app.navigateTo(`${testServerUrl}/test-page.html`, {timeout: 5000});

    const initial = await getWebviewInfo(app);
    expect(initial.length).toBeGreaterThanOrEqual(2);

    // Every pane shares the default session until a profile is assigned.
    expect(new Set(initial.map((w) => w.storagePath)).size).toBe(1);

    await createProfile(app, 'Isolated');
    await assignSecondPaneToProfile(app, 'Isolated');

    const afterAssignment = await getWebviewInfo(app);
    const storagePaths = afterAssignment.map((w) => w.storagePath);

    // The assigned pane now lives in its own partition directory.
    expect(new Set(storagePaths).size).toBeGreaterThan(1);
    expect(storagePaths.some((p) => p != null && p.includes('Partitions'))).toBe(true);

    // Write into the default-profile pane...
    await runInWebview(
      app,
      0,
      `document.cookie = 'profile_probe=default_value; path=/';
       window.localStorage.setItem('profile_probe', 'default_value');
       true`
    );

    // ...and it must not be visible from the pane on the other profile.
    const isolatedCookie = await runInWebview(app, 1, 'document.cookie');
    const isolatedStorage = await runInWebview(
      app,
      1,
      "window.localStorage.getItem('profile_probe')"
    );

    expect(isolatedCookie).not.toContain('profile_probe');
    expect(isolatedStorage).toBeNull();

    // The writing pane still sees its own values.
    const defaultCookie = await runInWebview(app, 0, 'document.cookie');
    const defaultStorage = await runInWebview(
      app,
      0,
      "window.localStorage.getItem('profile_probe')"
    );

    expect(defaultCookie).toContain('profile_probe=default_value');
    expect(defaultStorage).toBe('default_value');

    // Values written in the isolated pane must not leak back the other way —
    // cookies as well as localStorage, since they are separate stores.
    await runInWebview(
      app,
      1,
      `document.cookie = 'isolated_probe=isolated_value; path=/';
       window.localStorage.setItem('profile_probe', 'isolated_value');
       true`
    );

    const defaultStorageAfter = await runInWebview(
      app,
      0,
      "window.localStorage.getItem('profile_probe')"
    );
    const defaultCookieAfter = await runInWebview(app, 0, 'document.cookie');

    expect(defaultStorageAfter).toBe('default_value');
    expect(defaultCookieAfter).not.toContain('isolated_probe');
  });

  test('BrowserSync client is still injected on a non-default profile', async ({
    app,
    testServerUrl,
  }) => {
    await app.dismissModals();
    await app.navigateTo(`${testServerUrl}/test-page.html`, {timeout: 5000});

    await createProfile(app, 'HotReload');
    await assignSecondPaneToProfile(app, 'HotReload');

    // Session-scoped handlers (including the CSP rewrite that allows the
    // BrowserSync client) must apply to profile partitions too, or hot reload
    // silently dies on any pane that is not on the default profile.
    const hasBrowserSync = await runInWebview(
      app,
      1,
      "typeof window.___browserSync___ !== 'undefined'"
    );

    expect(hasBrowserSync).toBe(true);
  });
});

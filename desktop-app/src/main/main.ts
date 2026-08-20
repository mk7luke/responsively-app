/* eslint global-require: off, no-console: off, promise/always-return: off */

/**
 * This module executes inside of electron's main process. You can start
 * electron renderer process from here and communicate with the other processes
 * through IPC.
 *
 * When running `yarn run build` or `yarn run build:main`, this file is compiled to
 * `./src/main.js` using webpack. This gives us some performance wins.
 */
import path from 'path';
import {app, BrowserWindow, shell, screen, ipcMain} from 'electron';
import cli from './cli';
import {PROTOCOL} from '../common/constants';
import MenuBuilder from './menu';
import {resolveHtmlPath} from './util';
import {
  getBrowserSyncHost,
  getBrowserSyncPort,
  initInstance,
  stopWatchFiles,
  watchFiles,
} from './browser-sync';
import store from '../store';
import {initWebviewContextMenu} from './webview-context-menu/register';
import {initScreenshotHandlers} from './screenshot';
import {initDevtoolsHandlers} from './devtools';
import {initWebviewStorageManagerHandlers} from './webview-storage-manager';
import {initNativeFunctionHandlers} from './native-functions';
import {WebPermissionHandlers} from './web-permissions';
import {initHttpBasicAuthHandlers} from './http-basic-auth';
import {initSessionHandlers} from './session-handlers';
import {
  initProfileRegistryHandlers,
  seedProfileSessions,
} from './session-handlers/profile-registry';
import {initAppMetaHandlers} from './app-meta';
import {openUrl} from './protocol-handler';
import {AppUpdater} from './app-updater';

let windowShownOnOpen = false;

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient(PROTOCOL);
}

let urlToOpen: string | undefined = cli.input[0]?.includes('electronmon')
  ? undefined
  : cli.input[0];

let mainWindow: BrowserWindow | null = null;

initAppMetaHandlers();
initWebviewContextMenu();
initScreenshotHandlers();
initWebviewStorageManagerHandlers();
initNativeFunctionHandlers();
initProfileRegistryHandlers();

if (process.env.NODE_ENV === 'production') {
  const sourceMapSupport = require('source-map-support');
  sourceMapSupport.install();
}

// Suppress popups during E2E tests
if (process.env.E2E_TEST === 'true') {
  store.set('sponsorship.lastShown', Date.now());
  const seenVersions = store.get('seenReleaseNotes') ?? [];
  store.set('seenReleaseNotes', [...seenVersions, app.getVersion()]);
}

const isDebug = process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

if (isDebug) {
  require('electron-debug')();

  // Electron warns about Chrome extension permissions it doesn't implement
  // (e.g. Redux DevTools' 'contextMenus'). Node prints warnings through a
  // default 'warning' listener, so swap it for one that drops just those.
  const defaultWarningListeners = process.listeners('warning');
  process.removeAllListeners('warning');
  process.on('warning', (warning) => {
    if (warning.name === 'ExtensionLoadWarning') {
      return;
    }
    defaultWarningListeners.forEach((listener) => listener.call(process, warning));
  });
}

const installExtensions = async () => {
  const installer = require('electron-devtools-installer');
  // Only extensions relevant to this codebase; electron-devtools-installer@4
  // dropped some previously referenced ones (e.g. APOLLO_DEVELOPER_TOOLS), and
  // Ember Inspector's MV3 background crashes under Electron.
  const {REACT_DEVELOPER_TOOLS, REDUX_DEVTOOLS} = installer;
  const forceDownload = !!process.env.UPGRADE_EXTENSIONS;

  // electron-devtools-installer@4 still calls the deprecated session.loadExtension
  // and session.getAllExtensions APIs; silence just those deprecation logs.
  const previousNoDeprecation = process.noDeprecation;
  process.noDeprecation = true;
  try {
    return await installer
      .default([REACT_DEVELOPER_TOOLS, REDUX_DEVTOOLS], {forceDownload})
      .catch(console.log);
  } finally {
    process.noDeprecation = previousNoDeprecation;
  }
};

const createWindow = async () => {
  windowShownOnOpen = false;
  let isAppInitiated = false;
  if (process.env.E2E_TEST !== 'true') {
    await installExtensions();
  }

  const setIsAppInitiated = () => {
    isAppInitiated = true;
  };

  const isBuiltApp = app.isPackaged || process.env.E2E_TEST === 'true';
  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');

  const getAssetPath = (...paths: string[]): string => {
    return path.join(RESOURCES_PATH, ...paths);
  };

  const {width, height} = screen.getPrimaryDisplay().workAreaSize;

  mainWindow = new BrowserWindow({
    show: false,
    width,
    height,
    icon: getAssetPath('icon.png'),
    titleBarStyle: 'default',
    webPreferences: {
      preload: isBuiltApp
        ? path.join(__dirname, 'preload.js')
        : path.join(__dirname, '../../.erb/dll/preload.js'),
      webviewTag: true,
    },
  });
  initDevtoolsHandlers(mainWindow);
  initHttpBasicAuthHandlers(mainWindow);
  const webPermissionHandlers = WebPermissionHandlers(mainWindow);

  // The BrowserSync CSP rewrite, Accept-Language injection and permission
  // handlers are registered per session in ./session-handlers, so that panes
  // running on a profile partition get them too.

  mainWindow.loadURL(
    `${resolveHtmlPath('index.html')}${urlToOpen ? `?urlToOpen=${encodeURI(urlToOpen)}` : ''}`
  );

  const isWindows = process.platform === 'win32';
  let needsFocusFix = false;
  let triggeringProgrammaticBlur = false;

  mainWindow.on('blur', () => {
    if (!triggeringProgrammaticBlur) {
      needsFocusFix = true;
    }
  });

  mainWindow.on('focus', () => {
    if (isWindows && needsFocusFix) {
      needsFocusFix = false;
      triggeringProgrammaticBlur = true;
      setTimeout(function () {
        mainWindow!.blur();
        mainWindow!.focus();
        setTimeout(function () {
          triggeringProgrammaticBlur = false;
        }, 100);
      }, 100);
    }
  });

  mainWindow.on('ready-to-show', async () => {
    if (!isAppInitiated) {
      await initInstance();
      setIsAppInitiated();

      if (!mainWindow) {
        throw new Error('"mainWindow" is not defined');
      }
      webPermissionHandlers.init();
      if (process.env.START_MINIMIZED) {
        mainWindow.minimize();
      } else if (process.env.E2E_TEST === 'true' && process.env.E2E_HEADLESS === 'true') {
        windowShownOnOpen = true;
      } else if (process.env.E2E_TEST === 'true') {
        mainWindow.showInactive();
        windowShownOnOpen = true;
      } else {
        mainWindow.showInactive();
        if (!windowShownOnOpen) {
          windowShownOnOpen = true;
          mainWindow.show();
        } else {
          mainWindow.showInactive();
        }
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    console.log('window open handler', url);
    return {action: 'deny'};
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const appUpdater = new AppUpdater();

  const menuBuilder = new MenuBuilder(mainWindow, appUpdater);
  menuBuilder.buildMenu();

  // Open urls in the user's browser
  mainWindow.webContents.setWindowOpenHandler((edata) => {
    shell.openExternal(edata.url);
    return {action: 'deny'};
  });

  ipcMain.on('get-browser-sync-port', (event) => {
    event.returnValue = getBrowserSyncPort();
  });

  ipcMain.on('start-watching-file', async (event, fileInfo) => {
    let filePath = fileInfo.path.replace('file://', '');
    if (process.platform === 'win32') {
      filePath = filePath.replace(/^\//, '');
    }
    app.addRecentDocument(filePath);
    await stopWatchFiles();
    watchFiles(filePath);
  });

  ipcMain.on('stop-watcher', async () => {
    await stopWatchFiles();
  });
};

app.on('open-url', async (event, url) => {
  let actualURL = url.replace(`${PROTOCOL}://`, '');
  if (actualURL.indexOf('//') !== -1 && actualURL.indexOf('://') === -1) {
    // This hack is needed because the URL from the extension is missing the colon for some reason.
    actualURL = actualURL.replace('//', '://');
  }
  if (mainWindow == null) {
    // Will be handled by opened window
    urlToOpen = actualURL;
    await createWindow();
    return;
  }
  windowShownOnOpen = false;
  openUrl(actualURL, mainWindow);
});

/**
 * Add event listeners...
 */

app.on('window-all-closed', () => {
  // Respect the OSX convention of having the application in memory even
  // after all windows have been closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('certificate-error', (event, _, url, __, ___, callback) => {
  if (url.indexOf(getBrowserSyncHost()) !== -1) {
    event.preventDefault();
    return callback(true);
  }
  console.log('certificate-error event', url, getBrowserSyncHost());
  return callback(store.get('userPreferences.allowInsecureSSLConnections'));
});

app
  .whenReady()
  .then(() => {
    // Must run before any window or webview creates a session, so that every
    // session -- default or profile partition -- gets its handlers.
    initSessionHandlers();
    // Creates each persisted profile's session so its identity is known before
    // any pane loads a page.
    seedProfileSessions();
    createWindow();
    app.on('activate', () => {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (mainWindow === null) createWindow();
    });
  })
  .catch(console.log);

import {Session, WebContents, app, session} from 'electron';

import store from '../../store';
import {getBrowserSyncHost} from '../browser-sync';
import {applyBrowserSyncCsp} from './csp';

/**
 * Every session-scoped handler in the app is registered here.
 *
 * Before profiles existed, all panes shared session.defaultSession, so handlers
 * were registered directly on it. Panes on a non-default profile use their own
 * partition session, which would silently miss those handlers — hot reload
 * would break and Accept-Language and permission prompts would stop working.
 *
 * Wiring this through app.on('session-created') means any session, however it
 * comes into existence, is covered without a registration site having to
 * remember to opt in.
 */

export interface PermissionDelegate {
  requestPermission(
    webContents: WebContents,
    permission: string,
    callback: (granted: boolean) => void,
    requestingSession: Session
  ): void;
  checkPermission(
    webContents: WebContents | null,
    permission: string,
    requestingOrigin: string,
    requestingSession: Session
  ): boolean;
}

type PendingRequest = () => void;

const registeredSessions = new WeakSet<Session>();
const pendingRequests: PendingRequest[] = [];

let permissionDelegate: PermissionDelegate | null = null;

/**
 * The permissions manager is constructed alongside the main window, which
 * happens after the first sessions exist. Requests that arrive before then are
 * queued rather than denied, so nothing is lost to the race.
 */
export const setPermissionDelegate = (delegate: PermissionDelegate) => {
  permissionDelegate = delegate;

  while (pendingRequests.length > 0) {
    pendingRequests.shift()?.();
  }
};

export const registerSessionHandlers = (targetSession: Session) => {
  if (registeredSessions.has(targetSession)) {
    return;
  }
  registeredSessions.add(targetSession);

  targetSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const run = () => {
      if (permissionDelegate == null) {
        callback(false);
        return;
      }
      permissionDelegate.requestPermission(webContents, permission, callback, targetSession);
    };

    if (permissionDelegate == null) {
      pendingRequests.push(run);
      return;
    }

    run();
  });

  targetSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (permissionDelegate == null) {
      return false;
    }

    return permissionDelegate.checkPermission(
      webContents,
      permission,
      requestingOrigin,
      targetSession
    );
  });

  targetSession.webRequest.onBeforeSendHeaders(
    {
      urls: ['<all_urls>'],
    },
    (details, callback) => {
      const acceptLanguage = store.get('userPreferences.webRequestHeaderAcceptLanguage');
      if (acceptLanguage != null && acceptLanguage !== '') {
        details.requestHeaders['Accept-Language'] = acceptLanguage;
      }
      callback({requestHeaders: details.requestHeaders});
    }
  );

  // Add BrowserSync host to the allowed Content-Security-Policy origins
  targetSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.responseHeaders?.['content-security-policy']) {
      details.responseHeaders['content-security-policy'][0] = applyBrowserSyncCsp(
        details.responseHeaders['content-security-policy'][0],
        getBrowserSyncHost()
      );
    }
    callback({responseHeaders: details.responseHeaders});
  });
};

export const initSessionHandlers = () => {
  app.on('session-created', registerSessionHandlers);
  // session-created does not fire retroactively for the default session.
  registerSessionHandlers(session.defaultSession);
};

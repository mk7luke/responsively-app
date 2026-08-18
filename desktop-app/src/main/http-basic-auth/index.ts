import {AuthInfo, Session, app, BrowserWindow, ipcMain} from 'electron';
import {IPC_MAIN_CHANNELS} from '../../common/constants';

export type AuthRequestArgs = AuthInfo & {
  requestId: string;
};

export interface AuthResponseArgs {
  username: string;
  password: string;
  authInfo: AuthInfo;
}

type Callback = (username: string, password: string) => void;

// Queue of callbacks waiting on the same session+host authentication prompt.
const inProgressAuthentications: {[key: string]: Callback[]} = {};

// Correlates an in-flight AUTH_REQUEST back to the queue it belongs to, so the
// AUTH_RESPONSE that eventually arrives is routed to the right session/host
// rather than to every queue for that host.
const requestIdToKey: {[requestId: string]: string} = {};

// Electron's `Session` has no public API exposing its partition name, so we
// derive a stable numeric id per session via object identity instead.
const sessionIds = new WeakMap<Session, number>();
let nextSessionId = 1;
let nextRequestId = 1;

export const getSessionId = (session: Session | null | undefined): number => {
  if (!session) {
    return 0;
  }
  let id = sessionIds.get(session);
  if (id === undefined) {
    id = nextSessionId;
    nextSessionId += 1;
    sessionIds.set(session, id);
  }
  return id;
};

export const buildAuthKey = (sessionId: number, host: string): string => `${sessionId}::${host}`;

const generateRequestId = (): string => {
  const id = `${Date.now()}-${nextRequestId}`;
  nextRequestId += 1;
  return id;
};

let responseListenerRegistered = false;

// Registered once (not per-login, unlike the previous `ipcMain.once` per
// call, which re-registered a listener on every new host and leaked).
const registerResponseListener = () => {
  if (responseListenerRegistered) {
    return;
  }
  responseListenerRegistered = true;

  ipcMain.on(
    IPC_MAIN_CHANNELS.AUTH_RESPONSE,
    (_event, {authInfo, username, password}: AuthResponseArgs) => {
      // The renderer echoes back the exact authInfo object it received, so
      // the requestId we attached when sending AUTH_REQUEST comes back with it.
      const {requestId} = authInfo as AuthRequestArgs;
      const key = requestId ? requestIdToKey[requestId] : undefined;
      if (!key) {
        return;
      }
      delete requestIdToKey[requestId];

      const callbacks = inProgressAuthentications[key];
      delete inProgressAuthentications[key];
      callbacks?.forEach((cb) => cb(username, password));
    }
  );
};

const handleLogin = (
  authInfo: AuthInfo,
  sessionId: number,
  mainWindow: BrowserWindow,
  callback: Callback
) => {
  const key = buildAuthKey(sessionId, authInfo.host);

  if (inProgressAuthentications[key]) {
    inProgressAuthentications[key].push(callback);
    return;
  }
  inProgressAuthentications[key] = [callback];

  const requestId = generateRequestId();
  requestIdToKey[requestId] = key;

  const requestArgs: AuthRequestArgs = {...authInfo, requestId};
  mainWindow.webContents.send(IPC_MAIN_CHANNELS.AUTH_REQUEST, requestArgs);
};

export const initHttpBasicAuthHandlers = (mainWindow: BrowserWindow) => {
  registerResponseListener();

  app.on('login', (event, webContents, _request, authInfo, callback) => {
    event.preventDefault();
    // webContents can be undefined for some proxy-level auth prompts despite
    // Electron's typings; fall back to a stable "no session" id in that case.
    const sessionId = getSessionId(webContents?.session);
    handleLogin(authInfo, sessionId, mainWindow, callback);
  });
};

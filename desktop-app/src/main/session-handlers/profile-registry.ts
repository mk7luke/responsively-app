import {IpcMainEvent, Session, WebContents, ipcMain, session, webContents} from 'electron';

import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {DEFAULT_PROFILE_ID, Profile, getPartitionForProfile} from '../../common/profiles';
import store from '../../store';

/**
 * Maps webContents and sessions back to the profile they belong to.
 *
 * Electron exposes no way to ask a Session which partition it was created from,
 * so the mapping is built from two directions:
 *
 * 1. Session -> profile is seeded at startup from the persisted profile list.
 *    This is the authoritative source: a partition session belongs to exactly
 *    one profile, and the mapping exists before any pane loads, so a permission
 *    request raised while a guest page is still loading resolves correctly.
 * 2. webContents id -> profile is registered by the renderer as each pane
 *    attaches. It covers panes on the default session and profiles created
 *    during this run, and is only consulted when the session is not known.
 */

const profileByWebContentsId = new Map<number, string>();
const profileBySession = new WeakMap<Session, string>();
// Which renderer registered each guest, so only that renderer can unregister it.
const ownerByWebContentsId = new Map<number, number>();

const rememberSessionProfile = (targetSession: Session | null | undefined, profileId: string) => {
  if (targetSession == null || profileId === DEFAULT_PROFILE_ID) {
    return;
  }

  // A partition session belongs to exactly one profile for the life of the
  // process, so the first mapping wins. That keeps the seeded, authoritative
  // value from being redefined by a later registration.
  if (profileBySession.has(targetSession)) {
    return;
  }

  profileBySession.set(targetSession, profileId);
};

/**
 * Resolves the session a profile's data lives in. The default profile uses the
 * default session rather than a named partition.
 */
export const getSessionForProfile = (profileId: string): Session => {
  const partition = getPartitionForProfile(profileId);

  if (partition == null) {
    return session.defaultSession;
  }

  const profileSession = session.fromPartition(partition);
  rememberSessionProfile(profileSession, profileId);

  return profileSession;
};

const seedFromProfileList = (profiles: Profile[] | undefined) => {
  (profiles ?? []).forEach((profile) => {
    if (profile?.id == null || profile.id === DEFAULT_PROFILE_ID) {
      return;
    }
    getSessionForProfile(profile.id);
  });
};

/**
 * Creates every persisted profile's session up front and records which profile
 * it belongs to. Must run after app.whenReady(). Without this, a pane's profile
 * is only known once the renderer has registered it on dom-ready, and anything
 * the guest page does before that (a permission request from an inline script)
 * would be attributed to the default profile.
 */
export const seedProfileSessions = () => {
  try {
    seedFromProfileList(store.get('profiles') as Profile[] | undefined);

    // Profiles created while the app is running must be seeded too, otherwise
    // they carry the same early-permission-request gap this seeding closes:
    // their session would only become known once a pane reached dom-ready.
    // The renderer persists through the main-process store, so this fires as
    // soon as a profile is created.
    store.onDidChange('profiles', (profiles: Profile[] | undefined) => {
      try {
        seedFromProfileList(profiles);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Failed to seed sessions for updated profiles', e);
      }
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('Failed to seed profile sessions', e);
  }
};

export const registerWebContentsProfile = (
  webContentsId: number,
  profileId: string,
  ownerWebContentsId?: number
) => {
  profileByWebContentsId.set(webContentsId, profileId);
  if (ownerWebContentsId != null) {
    ownerByWebContentsId.set(webContentsId, ownerWebContentsId);
  }

  try {
    const contents = webContents.fromId(webContentsId);
    if (contents != null) {
      rememberSessionProfile(contents.session, profileId);
      // Ids are handed out by Electron and the map would otherwise keep an
      // entry for every pane ever created.
      contents.once('destroyed', () => {
        profileByWebContentsId.delete(webContentsId);
        ownerByWebContentsId.delete(webContentsId);
      });
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('Failed to resolve webContents for profile registration', e);
  }
};

/**
 * Removing by id alone is unsafe: a pane's React cleanup can run after its
 * replacement has already registered, and Electron may reuse a webContents id.
 * A stale unregister would then drop the live pane's mapping. Only remove the
 * registration that is actually still there.
 */
export const unregisterWebContentsProfile = (
  webContentsId: number,
  profileId?: string,
  requesterWebContentsId?: number
) => {
  const owner = ownerByWebContentsId.get(webContentsId);
  if (requesterWebContentsId != null && owner != null && owner !== requesterWebContentsId) {
    return;
  }

  if (profileId != null && profileByWebContentsId.get(webContentsId) !== profileId) {
    return;
  }

  profileByWebContentsId.delete(webContentsId);
  ownerByWebContentsId.delete(webContentsId);
};

export const getProfileIdForWebContents = (contents: WebContents | null | undefined): string => {
  if (contents == null) {
    return DEFAULT_PROFILE_ID;
  }

  // Session first: it is seeded from persisted state and cannot go stale, while
  // an id registration can lag behind or be dropped.
  return (
    profileBySession.get(contents.session) ??
    profileByWebContentsId.get(contents.id) ??
    DEFAULT_PROFILE_ID
  );
};

export const getProfileIdForSession = (targetSession: Session | null | undefined): string => {
  if (targetSession == null) {
    return DEFAULT_PROFILE_ID;
  }

  return profileBySession.get(targetSession) ?? DEFAULT_PROFILE_ID;
};

/**
 * The renderer supplies the webContents id, so confirm the target really is a
 * guest view owned by the sender before trusting the association. Previewed
 * pages cannot reach this channel today (the webview preload exposes no
 * contextBridge API), but the registry decides which profile's permissions
 * apply, so it should not take a renderer's word for which view it owns.
 */
const isRegistrationFromOwner = (event: IpcMainEvent, webContentsId: unknown): boolean => {
  if (typeof webContentsId !== 'number' || !Number.isInteger(webContentsId) || webContentsId <= 0) {
    return false;
  }

  const target = webContents.fromId(webContentsId);
  if (target == null || target.getType() !== 'webview') {
    return false;
  }

  return target.hostWebContents?.id === event.sender.id;
};

const isValidProfileId = (profileId: unknown): profileId is string =>
  typeof profileId === 'string' && profileId.length > 0 && profileId.length <= 128;

export const initProfileRegistryHandlers = () => {
  ipcMain.on(
    IPC_MAIN_CHANNELS.REGISTER_WEBVIEW_PROFILE,
    (event, {webContentsId, profileId}: {webContentsId: number; profileId: string}) => {
      if (!isValidProfileId(profileId) || !isRegistrationFromOwner(event, webContentsId)) {
        return;
      }

      registerWebContentsProfile(webContentsId, profileId, event.sender.id);
    }
  );

  ipcMain.on(
    IPC_MAIN_CHANNELS.UNREGISTER_WEBVIEW_PROFILE,
    (event, {webContentsId, profileId}: {webContentsId: number; profileId?: string}) => {
      if (typeof webContentsId !== 'number' || !Number.isInteger(webContentsId)) {
        return;
      }

      // The guest is usually already destroyed by the time this arrives, so
      // ownership cannot be re-derived from it. The owning renderer recorded at
      // registration is used instead, so only the renderer that registered a
      // guest can drop it; the profile id check additionally rejects a stale
      // message from that same renderer.
      unregisterWebContentsProfile(
        webContentsId,
        isValidProfileId(profileId) ? profileId : undefined,
        event.sender.id
      );
    }
  );
};

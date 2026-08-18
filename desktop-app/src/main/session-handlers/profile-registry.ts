import {Session, WebContents, ipcMain, session, webContents} from 'electron';

import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {DEFAULT_PROFILE_ID, getPartitionForProfile} from '../../common/profiles';

/**
 * Maps webContents and sessions back to the profile they belong to.
 *
 * Electron exposes no way to ask a Session which partition it was created from,
 * and the main process has no knowledge of which pane is on which profile. The
 * renderer owns that mapping, so it registers each pane's webContents as the
 * webview attaches, and everything main-side resolves through here.
 */

const profileByWebContentsId = new Map<number, string>();
const profileBySession = new WeakMap<Session, string>();

export const registerWebContentsProfile = (webContentsId: number, profileId: string) => {
  profileByWebContentsId.set(webContentsId, profileId);

  const contents = webContents.fromId(webContentsId);
  if (contents != null) {
    profileBySession.set(contents.session, profileId);
  }
};

export const unregisterWebContentsProfile = (webContentsId: number) => {
  profileByWebContentsId.delete(webContentsId);
};

export const getProfileIdForWebContents = (contents: WebContents | null | undefined): string => {
  if (contents == null) {
    return DEFAULT_PROFILE_ID;
  }

  return (
    profileByWebContentsId.get(contents.id) ??
    profileBySession.get(contents.session) ??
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
 * Resolves the session a profile's data lives in. The default profile uses the
 * default session rather than a named partition.
 */
export const getSessionForProfile = (profileId: string): Session => {
  const partition = getPartitionForProfile(profileId);

  return partition == null ? session.defaultSession : session.fromPartition(partition);
};

export const initProfileRegistryHandlers = () => {
  ipcMain.on(
    IPC_MAIN_CHANNELS.REGISTER_WEBVIEW_PROFILE,
    (_event, {webContentsId, profileId}: {webContentsId: number; profileId: string}) => {
      registerWebContentsProfile(webContentsId, profileId);
    }
  );

  ipcMain.on(
    IPC_MAIN_CHANNELS.UNREGISTER_WEBVIEW_PROFILE,
    (_event, {webContentsId}: {webContentsId: number}) => {
      unregisterWebContentsProfile(webContentsId);
    }
  );
};

import fs from 'fs/promises';
import path from 'path';

import {ClearStorageDataOptions, app, ipcMain, session, webContents} from 'electron';

import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {getPartitionForProfile, isDefaultProfile} from '../../common/profiles';
import {getSessionForProfile} from '../session-handlers/profile-registry';
import {clearPermissionsForProfile} from '../web-permissions';

export interface DeleteStorageArgs {
  webContentsId: number;
  storages?: string[];
}

export interface DeleteStorageResult {
  done: boolean;
}

export interface ClearProfileStorageArgs {
  profileId: string;
  storages?: string[];
}

export interface ClearProfileStorageResult {
  done: boolean;
}

export interface DestroyProfileStorageArgs {
  profileId: string;
}

export interface DestroyProfileStorageResult {
  done: boolean;
}

const deleteStorage = async (arg: DeleteStorageArgs): Promise<DeleteStorageResult> => {
  const {webContentsId, storages} = arg;
  if (storages?.length === 1 && storages[0] === 'network-cache') {
    await webContents.fromId(webContentsId)?.session.clearCache();
  } else {
    await webContents
      .fromId(webContentsId)
      ?.session.clearStorageData({storages} as ClearStorageDataOptions);
  }
  return {done: true};
};

/**
 * Clears a profile's storage by profile id rather than by webContents, so it
 * works even when the profile has no open pane (e.g. a "Clear this profile's
 * data" button in profile management UI).
 */
const clearProfileStorage = async (
  arg: ClearProfileStorageArgs
): Promise<ClearProfileStorageResult> => {
  const {profileId, storages} = arg;
  const profileSession = getSessionForProfile(profileId);

  if (storages?.length === 1 && storages[0] === 'network-cache') {
    await profileSession.clearCache();
  } else {
    await profileSession.clearStorageData({storages} as ClearStorageDataOptions);
    // Permission grants are persisted separately from session storage, so a
    // full clear has to drop them as well or a "cleared" profile keeps its
    // camera and microphone grants.
    clearPermissionsForProfile(profileId);
  }
  return {done: true};
};

/**
 * Derives the on-disk directory name Electron uses for a named partition
 * under `<userData>/Partitions/`. Electron strips the `persist:` prefix and
 * lowercases the remainder -- verified empirically against Electron 43:
 * `session.fromPartition('persist:profile-Test-ABC-123')` persists to
 * `Partitions/profile-test-abc-123` on disk.
 */
export const getPartitionStorageDirName = (partition: string): string =>
  partition.replace(/^persist:/, '').toLowerCase();

/**
 * Permanently destroys a deleted profile's on-disk data: clears its storage
 * and cache, then best-effort removes its partition directory. Refuses to
 * act on the default profile -- that maps to the default session, which
 * holds the user's real (non-profile) browsing data, not a deletable
 * profile.
 */
export const destroyProfileStorage = async (
  arg: DestroyProfileStorageArgs
): Promise<DestroyProfileStorageResult> => {
  const {profileId} = arg;

  if (isDefaultProfile(profileId)) {
    return {done: false};
  }

  const partition = getPartitionForProfile(profileId);
  if (partition == null) {
    return {done: false};
  }

  const profileSession = session.fromPartition(partition);
  await profileSession.clearStorageData();
  await profileSession.clearCache();
  clearPermissionsForProfile(profileId);

  try {
    const partitionDir = path.join(
      app.getPath('userData'),
      'Partitions',
      getPartitionStorageDirName(partition)
    );
    await fs.rm(partitionDir, {recursive: true, force: true});
  } catch (error) {
    // The directory can still be locked while a session object is alive
    // elsewhere in the process; tolerate failure rather than throwing.
    console.error(`Failed to remove partition directory for profile ${profileId}`, error);
  }

  return {done: true};
};

export const initWebviewStorageManagerHandlers = () => {
  ipcMain.handle(
    'delete-storage',
    async (_, arg: DeleteStorageArgs): Promise<DeleteStorageResult> => {
      return deleteStorage(arg);
    }
  );

  ipcMain.handle(
    IPC_MAIN_CHANNELS.CLEAR_PROFILE_STORAGE,
    async (_, arg: ClearProfileStorageArgs): Promise<ClearProfileStorageResult> => {
      return clearProfileStorage(arg);
    }
  );

  ipcMain.handle(
    IPC_MAIN_CHANNELS.DESTROY_PROFILE_STORAGE,
    async (_, arg: DestroyProfileStorageArgs): Promise<DestroyProfileStorageResult> => {
      return destroyProfileStorage(arg);
    }
  );
};

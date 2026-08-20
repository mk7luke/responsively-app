import {BrowserWindow, ipcMain} from 'electron';
import PermissionsManager, {PERMISSION_STATE} from './PermissionsManager';
import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {DEFAULT_PROFILE_ID} from '../../common/profiles';
import {setPermissionDelegate} from '../session-handlers';
import {
  getProfileIdForWebContents,
  getProfileIdForSession,
} from '../session-handlers/profile-registry';

// Permission records live outside Electron's session storage, so clearing or
// deleting a profile has to drop them too. The storage manager owns those IPC
// endpoints and reaches the live manager through here.
let activePermissionsManager: PermissionsManager | null = null;

export const clearPermissionsForProfile = (profileId: string) => {
  activePermissionsManager?.clearProfilePermissions(profileId);
};

export const WebPermissionHandlers = (mainWindow: BrowserWindow) => {
  const permissionsManager = new PermissionsManager(mainWindow);
  activePermissionsManager = permissionsManager;
  return {
    init: () => {
      // Permission handlers are registered per session by the session-handlers
      // module, which covers profile partitions as well as the default session.
      setPermissionDelegate({
        requestPermission: (webContents, permission, callback) => {
          permissionsManager.requestPermission(
            getProfileIdForWebContents(webContents),
            new URL(webContents.getURL()).origin,
            permission,
            callback
          );
        },
        checkPermission: (webContents, permission, requestingOrigin, requestingSession) => {
          const profileId =
            webContents != null
              ? getProfileIdForWebContents(webContents)
              : getProfileIdForSession(requestingSession);
          const status = permissionsManager.getPermissionState(
            profileId,
            requestingOrigin,
            permission
          );
          return status === PERMISSION_STATE.GRANTED;
        },
      });

      // Add IPC handlers for site permissions management
      ipcMain.handle(
        IPC_MAIN_CHANNELS.GET_SITE_PERMISSIONS,
        (_event, origin: string, profileId: string = DEFAULT_PROFILE_ID) => {
          return permissionsManager.getSitePermissions(profileId, origin);
        }
      );

      ipcMain.handle(
        IPC_MAIN_CHANNELS.UPDATE_SITE_PERMISSION,
        (
          _event,
          {
            origin,
            type,
            state,
            profileId = DEFAULT_PROFILE_ID,
          }: {origin: string; type: string; state: string; profileId?: string}
        ) => {
          permissionsManager.updateSitePermission(
            profileId,
            origin,
            type,
            state as (typeof PERMISSION_STATE)[keyof typeof PERMISSION_STATE]
          );
          return true;
        }
      );

      ipcMain.handle(
        IPC_MAIN_CHANNELS.CLEAR_SITE_PERMISSIONS,
        (_event, origin: string, profileId: string = DEFAULT_PROFILE_ID) => {
          permissionsManager.clearSitePermissions(profileId, origin);
          return true;
        }
      );
    },
    clearProfilePermissions: (profileId: string) => {
      permissionsManager.clearProfilePermissions(profileId);
    },
  };
};

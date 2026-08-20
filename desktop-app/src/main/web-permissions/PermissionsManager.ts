import {BrowserWindow, ipcMain} from 'electron';
import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {DEFAULT_PROFILE_ID} from '../../common/profiles';
import {getSessionForProfile} from '../session-handlers/profile-registry';
import store from '../../store';

export interface PermissionRequestArg {
  permission: string;
  requestingOrigin: string;
  profileId: string;
}

export interface PermissionResponseArg {
  permissionRequest: PermissionRequestArg;
  allow: boolean;
}

export const PERMISSION_STATE = {
  GRANTED: 'GRANTED',
  DENIED: 'DENIED',
  PROMPT: 'PROMPT',
  UNKNOWN: 'UNKNOWN',
} as const;

type PermissionState = (typeof PERMISSION_STATE)[keyof typeof PERMISSION_STATE];

interface PersistedPermission {
  profileId?: string;
  origin: string;
  permissions: {
    type: string;
    status: PermissionState;
  }[];
}

type PermissionRecords = Record<string, PermissionState>;

/**
 * Permission decisions are scoped per profile: granting the camera to a site as
 * one account must not grant it to the same site in another profile.
 */
type ProfilePermissions = Record<string, Record<string, PermissionRecords>>;

type PermissionCallback = (permissionGranted: boolean) => void;

const loadPermissions = (): ProfilePermissions => {
  return (store.get('webPermissions') as PersistedPermission[]).reduce(
    (acc, {profileId, origin, permissions: permissionRecords}) => {
      const profile = profileId ?? DEFAULT_PROFILE_ID;

      if (acc[profile] == null) {
        acc[profile] = {};
      }

      acc[profile][origin] = permissionRecords.reduce((records, {type, status}) => {
        records[type] = status;
        return records;
      }, {} as PermissionRecords);

      return acc;
    },
    {} as ProfilePermissions
  );
};

const savePermissions = (permissions: ProfilePermissions) => {
  const persistedPermissions = Object.entries(permissions).flatMap(([profileId, origins]) =>
    Object.entries(origins).map(([origin, permissionRecords]) => ({
      profileId,
      origin,
      permissions: Object.entries(permissionRecords)
        .filter(([, status]) => {
          return status === PERMISSION_STATE.GRANTED || status === PERMISSION_STATE.DENIED;
        })
        .map(([type, status]) => ({
          type,
          status,
        })),
    }))
  );
  store.set('webPermissions', persistedPermissions);
};

/**
 * Clears cached permission decisions for an origin in the session that profile
 * uses, so a reset actually takes effect for that profile only.
 */
const clearOriginStorage = (profileId: string, origin: string) => {
  getSessionForProfile(profileId)
    .clearStorageData({
      origin,
      storages: [],
    })
    .catch((e) => {
      // eslint-disable-next-line no-console
      console.error('Failed to clear storage data for origin:', origin, e);
    });
};

class PermissionsManager {
  permissions: ProfilePermissions;

  callbacks: Record<string, PermissionCallback[]> = {};

  mainWindow: BrowserWindow;

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
    this.permissions = loadPermissions();
    const handler = (_event: Electron.IpcMainInvokeEvent, arg: PermissionResponseArg) => {
      const profileId = arg.permissionRequest.profileId ?? DEFAULT_PROFILE_ID;
      this.setPermissionState(
        profileId,
        arg.permissionRequest.requestingOrigin,
        arg.permissionRequest.permission,
        arg.allow ? PERMISSION_STATE.GRANTED : PERMISSION_STATE.DENIED
      );
      const key = `${profileId}-${arg.permissionRequest.requestingOrigin}-${arg.permissionRequest.permission}`;
      const callbacks = this.callbacks[key];

      if (callbacks) {
        callbacks.forEach((callback) => callback(arg.allow));
        this.callbacks[key] = [];
      }
    };
    const PERMISSION_RESPONSE_CHANNEL = IPC_MAIN_CHANNELS.PERMISSION_RESPONSE;
    if (ipcMain.listeners(PERMISSION_RESPONSE_CHANNEL).length === 0) {
      try {
        ipcMain.handle(PERMISSION_RESPONSE_CHANNEL, handler);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Error adding listener for permission response channel', e);
      }
    }
  }

  getProfilePermissions(profileId: string): Record<string, PermissionRecords> {
    if (this.permissions[profileId] == null) {
      this.permissions[profileId] = {};
    }

    return this.permissions[profileId];
  }

  getPermissionState(profileId: string, origin: string, type: string): PermissionState {
    const permissions = this.getProfilePermissions(profileId)[origin];
    return permissions ? permissions[type] : PERMISSION_STATE.UNKNOWN;
  }

  setPermissionState(profileId: string, origin: string, type: string, state: PermissionState) {
    const profilePermissions = this.getProfilePermissions(profileId);
    const permissions = profilePermissions[origin];
    if (permissions) {
      permissions[type] = state;
    } else {
      profilePermissions[origin] = {
        [type]: state,
      };
    }
    savePermissions(this.permissions);

    this.mainWindow.webContents.send(IPC_MAIN_CHANNELS.PERMISSION_UPDATED, {
      profileId,
      origin,
      type,
      state,
    });
  }

  requestPermission(
    profileId: string,
    origin: string,
    type: string,
    callback: PermissionCallback
  ): void {
    const profilePermissions = this.getProfilePermissions(profileId);
    profilePermissions[origin] = profilePermissions[origin] || {};
    const currentState = profilePermissions[origin][type];

    const key = `${profileId}-${origin}-${type}`;
    let callbacks = this.callbacks[key];
    if (callbacks === undefined) {
      callbacks = [];
      this.callbacks[key] = callbacks;
    }

    // If permission is explicitly granted, allow immediately
    if (currentState === PERMISSION_STATE.GRANTED) {
      callback(true);
      return;
    }

    // If permission is explicitly denied, block immediately
    if (currentState === PERMISSION_STATE.DENIED) {
      callback(false);
      return;
    }

    // For PROMPT or UNKNOWN states, show permission dialog
    // Set to PROMPT state to indicate it's requesting
    if (currentState !== PERMISSION_STATE.PROMPT) {
      profilePermissions[origin][type] = PERMISSION_STATE.PROMPT;
    }

    callbacks.push(callback);

    // Only show dialog if no other requests are pending for this permission
    if (callbacks.length === 1) {
      this.mainWindow.webContents.send(IPC_MAIN_CHANNELS.PERMISSION_REQUEST, {
        permission: type,
        requestingOrigin: origin,
        profileId,
      });
    }
  }

  getSitePermissions(profileId: string, origin: string) {
    const permissions = this.getProfilePermissions(profileId)[origin] || {};
    const commonPermissions = [
      {type: 'camera', displayName: 'Camera', icon: 'mdi:camera'},
      {type: 'microphone', displayName: 'Microphone', icon: 'mdi:microphone'},
      {type: 'geolocation', displayName: 'Location', icon: 'mdi:map-marker'},
      {type: 'notifications', displayName: 'Notifications', icon: 'mdi:bell'},
      {
        type: 'clipboard-read',
        displayName: 'Clipboard',
        icon: 'mdi:content-paste',
      },
      {type: 'fullscreen', displayName: 'Fullscreen', icon: 'mdi:fullscreen'},
      {type: 'midi', displayName: 'MIDI Devices', icon: 'mdi:piano'},
      {
        type: 'pointerLock',
        displayName: 'Pointer Lock',
        icon: 'mdi:cursor-move',
      },
    ];

    return commonPermissions.map((permission) => ({
      ...permission,
      state: permissions[permission.type] || PERMISSION_STATE.UNKNOWN,
    }));
  }

  updateSitePermission(profileId: string, origin: string, type: string, state: PermissionState) {
    // If changing to PROMPT state, clear any cached permission decisions in the session
    if (state === PERMISSION_STATE.PROMPT) {
      // Clear storage data for this origin to ensure fresh permission requests
      clearOriginStorage(profileId, origin);
    }

    this.setPermissionState(profileId, origin, type, state);
  }

  clearSitePermissions(profileId: string, origin: string) {
    const profilePermissions = this.getProfilePermissions(profileId);
    const permissions = profilePermissions[origin];
    if (permissions) {
      // Clear storage data for this origin to ensure fresh permission requests
      clearOriginStorage(profileId, origin);

      // Notify about each permission being cleared (reset to UNKNOWN)
      Object.keys(permissions).forEach((type) => {
        this.mainWindow.webContents.send(IPC_MAIN_CHANNELS.PERMISSION_UPDATED, {
          profileId,
          origin,
          type,
          state: PERMISSION_STATE.UNKNOWN,
        });
      });
    }

    delete profilePermissions[origin];
    savePermissions(this.permissions);
  }

  /**
   * Drops every permission decision belonging to a profile, used when a profile
   * is deleted or its data cleared.
   */
  clearProfilePermissions(profileId: string) {
    delete this.permissions[profileId];
    savePermissions(this.permissions);
  }
}

export default PermissionsManager;

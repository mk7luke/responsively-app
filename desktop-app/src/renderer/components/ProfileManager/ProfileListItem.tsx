import {Icon} from '@iconify/react';
import {useState} from 'react';
import {DEFAULT_PROFILE_ID, Profile} from 'common/profiles';
import {IPC_MAIN_CHANNELS} from 'common/constants';
import type {
  ClearProfileStorageArgs,
  ClearProfileStorageResult,
} from 'main/webview-storage-manager';
import Button from '../Button';
import {ConfirmDialog} from '../ConfirmDialog';

interface Props {
  profile: Profile;
  onEdit: (profile: Profile) => void;
  onDelete: (profile: Profile) => void;
}

const ProfileListItem = ({profile, onEdit, onDelete}: Props) => {
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const isDefault = profile.id === DEFAULT_PROFILE_ID;

  const handleClearData = async () => {
    await window.electron.ipcRenderer.invoke<ClearProfileStorageArgs, ClearProfileStorageResult>(
      IPC_MAIN_CHANNELS.CLEAR_PROFILE_STORAGE,
      {profileId: profile.id}
    );
  };

  return (
    <div className="flex w-full items-center justify-between gap-2 rounded bg-slate-300 px-3 py-2 dark:bg-slate-600">
      <div className="flex items-center gap-3">
        <span
          className="h-4 w-4 shrink-0 rounded-full"
          style={{backgroundColor: profile.color}}
          title={profile.color}
        />
        <span>{profile.name}</span>
        {isDefault ? <span className="text-xs opacity-60">(default)</span> : null}
      </div>
      <div className="flex items-center gap-1">
        <Button onClick={() => onEdit(profile)} title="Edit Profile">
          <Icon icon="ic:baseline-edit" />
        </Button>
        <Button onClick={() => setIsClearConfirmOpen(true)} title="Clear this profile's data">
          <Icon icon="mdi:broom" />
        </Button>
        {!isDefault ? (
          <Button onClick={() => setIsDeleteConfirmOpen(true)} title="Delete Profile">
            <Icon icon="ic:twotone-delete" />
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={isDeleteConfirmOpen}
        onClose={() => setIsDeleteConfirmOpen(false)}
        onConfirm={() => onDelete(profile)}
        confirmText={`Delete profile "${profile.name}"? This will permanently remove its browsing data.`}
      />
      <ConfirmDialog
        open={isClearConfirmOpen}
        onClose={() => setIsClearConfirmOpen(false)}
        onConfirm={handleClearData}
        confirmText={`Clear all browsing data for profile "${profile.name}"?`}
      />
    </div>
  );
};

export default ProfileListItem;

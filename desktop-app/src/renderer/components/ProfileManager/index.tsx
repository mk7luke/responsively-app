import {useState} from 'react';
import {Icon} from '@iconify/react';
import {useDispatch, useSelector} from 'react-redux';
import {Profile} from 'common/profiles';
import {IPC_MAIN_CHANNELS} from 'common/constants';
import type {
  DestroyProfileStorageArgs,
  DestroyProfileStorageResult,
} from 'main/webview-storage-manager';
import {
  addProfile,
  deleteProfile,
  renameProfile,
  selectProfiles,
  setProfileColor,
} from 'renderer/store/features/profiles';
import {removeProfileAssignments} from 'renderer/store/features/device-manager';
import {APP_VIEWS, setAppView} from 'renderer/store/features/ui';
import Button from '../Button';
import {Divider} from '../Divider';
import ProfileListItem from './ProfileListItem';
import ProfileDetailsModal from './ProfileDetailsModal';

const ProfileManager = () => {
  const dispatch = useDispatch();
  const profiles = useSelector(selectProfiles);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState<boolean>(false);
  const [selectedProfile, setSelectedProfile] = useState<Profile | undefined>(undefined);

  const openCreateModal = () => {
    setSelectedProfile(undefined);
    setIsDetailsModalOpen(true);
  };

  const openEditModal = (profile: Profile) => {
    setSelectedProfile(profile);
    setIsDetailsModalOpen(true);
  };

  const closeModal = () => {
    setSelectedProfile(undefined);
    setIsDetailsModalOpen(false);
  };

  const handleSaveProfile = (profile: Profile, isNew: boolean) => {
    if (isNew) {
      dispatch(addProfile(profile));
      return;
    }

    dispatch(renameProfile({id: profile.id, name: profile.name}));
    dispatch(setProfileColor({id: profile.id, color: profile.color}));
  };

  const handleDeleteProfile = async (profile: Profile) => {
    // Destroy the data first. Dropping the profile from the UI before its
    // storage is gone would strand the partition on disk with no way to reach
    // it again, while the UI claimed the delete succeeded.
    try {
      const result = await window.electron.ipcRenderer.invoke<
        DestroyProfileStorageArgs,
        DestroyProfileStorageResult
      >(IPC_MAIN_CHANNELS.DESTROY_PROFILE_STORAGE, {profileId: profile.id});

      if (!result?.done) {
        throw new Error(`Storage for profile ${profile.id} was not destroyed`);
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Failed to delete profile', profile.id, e);
      // eslint-disable-next-line no-alert
      alert(`Could not delete profile "${profile.name}". Its data is still on disk.`);
      return;
    }

    dispatch(deleteProfile(profile.id));
    dispatch(removeProfileAssignments(profile.id));
  };

  return (
    <div className="mx-auto flex w-4/5 flex-col gap-4 rounded-lg p-8">
      <div className="flex w-full justify-end text-3xl">
        <Button onClick={() => dispatch(setAppView(APP_VIEWS.BROWSER))} title="Close">
          <Icon icon="ic:round-close" fontSize={18} />
        </Button>
      </div>
      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold">Profile Manager</h2>
          <Button className="rounded-l px-2" onClick={openCreateModal} isActive>
            <Icon icon="ic:baseline-add" />
            <span className="pl-2 pr-2">New Profile</span>
          </Button>
        </div>
        <Divider />
        <div className="mt-4 flex flex-col gap-2">
          {profiles.map((profile) => (
            <ProfileListItem
              key={profile.id}
              profile={profile}
              onEdit={openEditModal}
              onDelete={handleDeleteProfile}
            />
          ))}
        </div>
      </div>
      <ProfileDetailsModal
        profile={selectedProfile}
        existingProfiles={profiles}
        isOpen={isDetailsModalOpen}
        onClose={closeModal}
        onSaveProfile={handleSaveProfile}
      />
    </div>
  );
};

export default ProfileManager;

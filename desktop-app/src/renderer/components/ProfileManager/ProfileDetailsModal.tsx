import {useEffect, useState} from 'react';
import {v4 as uuidv4} from 'uuid';
import {Profile, PROFILE_COLORS} from 'common/profiles';
import Button from '../Button';
import Input from '../Input';
import Modal from '../Modal';
import ColorSwatchPicker from './ColorSwatchPicker';

interface Props {
  profile?: Profile;
  existingProfiles: Profile[];
  isOpen: boolean;
  onClose: () => void;
  onSaveProfile: (profile: Profile, isNew: boolean) => void;
}

const ProfileDetailsModal = ({
  profile,
  existingProfiles,
  isOpen,
  onClose,
  onSaveProfile,
}: Props) => {
  const [name, setName] = useState<string>(profile?.name ?? '');
  const [color, setColor] = useState<string>(profile?.color ?? PROFILE_COLORS[0]);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setColor(profile.color);
    } else {
      setName('');
      setColor(PROFILE_COLORS[0]);
    }
  }, [profile, isOpen]);

  const isNew = profile == null;

  const handleSave = () => {
    const trimmedName = name.trim();

    if (trimmedName.length === 0) {
      // eslint-disable-next-line no-alert
      return alert('Profile name cannot be empty');
    }

    const existingProfile = existingProfiles.find((p) => p.name === trimmedName);
    const doesProfileExist =
      existingProfile != null && (isNew || existingProfile.id !== profile.id);

    if (doesProfileExist) {
      // eslint-disable-next-line no-alert
      return alert('A profile with this name already exists, try a different name');
    }

    onSaveProfile(
      {
        id: profile?.id ?? uuidv4(),
        name: trimmedName,
        color,
      },
      isNew
    );

    return onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isNew ? 'New Profile' : 'Edit Profile'}>
      <div className="flex w-[320px] flex-col gap-4">
        <Input
          label="Profile Name"
          type="text"
          placeholder="Work"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="flex flex-col gap-2">
          <span>Colour</span>
          <ColorSwatchPicker value={color} onChange={setColor} />
        </div>
        <div className="flex flex-row justify-end gap-2">
          <Button className="px-2" onClick={onClose}>
            Cancel
          </Button>
          <Button className="px-2" onClick={handleSave} isActive>
            {isNew ? 'Add' : 'Save'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default ProfileDetailsModal;

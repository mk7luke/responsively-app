import {Icon} from '@iconify/react';
import {Device} from 'common/deviceList';
import {isDefaultProfile} from 'common/profiles';
import {useDispatch, useSelector} from 'react-redux';
import {DropDown} from 'renderer/components/DropDown';
import {
  selectActiveSuite,
  selectDeviceProfileId,
  setDeviceProfile,
} from 'renderer/store/features/device-manager';
import {selectProfileById, selectProfiles} from 'renderer/store/features/profiles';

interface Props {
  device: Device;
}

/**
 * Assigns a pane to a profile. Changing this recreates the pane's webview,
 * since a partition cannot be changed on an attached element.
 */
const ProfileSelector = ({device}: Props) => {
  const dispatch = useDispatch();
  const profiles = useSelector(selectProfiles);
  const activeSuite = useSelector(selectActiveSuite);
  const profileId = useSelector(selectDeviceProfileId(device.id));
  const profile = useSelector(selectProfileById(profileId));

  const options = profiles.map((option) => ({
    label: (
      <span className="flex items-center gap-2">
        <span
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{backgroundColor: option.color}}
        />
        {option.name}
      </span>
    ),
    onClick: () => {
      dispatch(
        setDeviceProfile({
          suite: activeSuite.id,
          deviceId: device.id,
          profileId: option.id,
        })
      );
    },
  }));

  return (
    <DropDown
      className="!px-1"
      label={
        <span
          className="flex items-center"
          title={`Profile: ${profile.name}`}
          data-testid="device-profile-selector"
        >
          {isDefaultProfile(profile.id) ? (
            <Icon icon="mdi:account-circle-outline" />
          ) : (
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full"
              style={{backgroundColor: profile.color}}
            />
          )}
        </span>
      }
      options={options}
    />
  );
};

export default ProfileSelector;

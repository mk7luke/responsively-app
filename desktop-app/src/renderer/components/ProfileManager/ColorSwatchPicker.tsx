import cx from 'classnames';
import {PROFILE_COLORS} from 'common/profiles';

interface Props {
  value: string;
  onChange: (color: string) => void;
}

const ColorSwatchPicker = ({value, onChange}: Props) => {
  return (
    <div className="flex flex-row flex-wrap gap-2">
      {PROFILE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          title={color}
          aria-label={`Select colour ${color}`}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
          className={cx('h-6 w-6 rounded-full border-2 transition-colors', {
            'border-slate-900 dark:border-white': value === color,
            'border-transparent': value !== color,
          })}
          style={{backgroundColor: color}}
        />
      ))}
    </div>
  );
};

export default ColorSwatchPicker;

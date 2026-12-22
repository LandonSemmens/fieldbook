import { setTheme, useTheme } from '../theme';
import { Segments } from './Segments';

/** Light, Dark, or match the device. `device` is "phone" or "PC". */
export function ThemePicker({ device }: { device: 'phone' | 'PC' }) {
  const pref = useTheme();
  return (
    <section className="fb-card fb-stack">
      <div>
        <div className="fb-menu__label">Light or dark</div>
        <div className="fb-muted fb-menu__hint">Light is easier to read in the sun. Printed sheets are always black on white.</div>
      </div>
      <Segments
        label="Light or dark"
        value={pref}
        onChange={setTheme}
        options={[
          { id: 'light', label: 'Light' },
          { id: 'dark', label: 'Dark' },
          { id: 'system', label: `Match my ${device}` },
        ]}
      />
    </section>
  );
}

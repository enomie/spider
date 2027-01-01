/** Buttons for what the humanoid has in its hands, shown beside its part choices. */
import { HOLDABLES, type HoldableName } from './holdables';
import { t } from './i18n';

export const WEAPONS = ['none', ...(Object.keys(HOLDABLES) as HoldableName[])] as const;
export type Weapon = (typeof WEAPONS)[number];

export function createWeaponPicker(host: HTMLElement, onChange: (weapon: Weapon) => void, onCrate: () => void) {
  const bar = document.createElement('div');
  bar.className = 'segmented';
  bar.setAttribute('role', 'group');
  host.append(bar);
  let chosen: Weapon = 'none';

  // not in the hands: it only stands a crate there
  const crate = document.createElement('button');
  crate.type = 'button';
  crate.addEventListener('click', () => {
    crate.blur();
    onCrate();
  });
  bar.append(crate);

  const ammo = document.createElement('output');
  ammo.className = 'ammo';
  host.append(ammo);

  const buttons = WEAPONS.map((weapon) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      // the keys of the game must not press it again
      button.blur();
      choose(weapon);
    });
    bar.append(button);
    return [weapon, button] as const;
  });

  const choose = (weapon: Weapon): void => {
    chosen = weapon;
    for (const [own, button] of buttons) button.setAttribute('aria-pressed', String(own === chosen));
    onChange(chosen);
  };
  const relabel = (): void => {
    bar.setAttribute('aria-label', t('weapon.title'));
    ammo.title = t('weapon.ammo');
    crate.textContent = t('weapon.crate');
    for (const [weapon, button] of buttons) button.textContent = t(`weapon.${weapon}`);
  };
  relabel();
  choose(chosen);

  return {
    relabel,
    /** rounds left of what is held; null with nothing */
    showAmmo: (rounds: number | null): void => {
      const text = rounds === null ? '' : String(rounds);
      if (ammo.value !== text) ammo.value = text;
    },
    /** its key: takes it out, or puts it away if it is */
    toggle: (weapon: Weapon): void => choose(chosen === weapon ? 'none' : weapon),
    choose,
  };
}

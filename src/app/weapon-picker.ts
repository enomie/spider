/** Buttons for what the humanoid has in its hands, shown beside its part choices. */
import { HOLDABLES, type HoldableName } from './holdables';
import { t } from './i18n';

export const WEAPONS = ['none', ...(Object.keys(HOLDABLES) as HoldableName[]), 'crate'] as const;
export type Weapon = (typeof WEAPONS)[number];

export function createWeaponPicker(host: HTMLElement, onChange: (weapon: Weapon) => void) {
  const bar = document.createElement('div');
  bar.className = 'segmented';
  bar.setAttribute('role', 'group');
  host.append(bar);
  let chosen: Weapon = 'none';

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
    /** the next one of the list, after the last the first */
    cycle: (): void => choose(WEAPONS[(WEAPONS.indexOf(chosen) + 1) % WEAPONS.length]!),
  };
}

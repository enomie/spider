/** What the colors of the posture view mean, shown while there is one. */
import type { PostureReading } from '../core/posture';
import { ROLE_COLORS } from '../render/posture-view';
import { t } from './i18n';

export function createPostureLegend() {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;left:8px;bottom:8px;padding:8px 10px;border-radius:8px;background:#000a;color:#fff;font:13px system-ui;pointer-events:none';
  root.hidden = true;
  document.body.append(root);
  let shown = '';
  return {
    update(reading: PostureReading | null): void {
      root.hidden = !reading;
      if (!reading) return;
      const lines = Object.entries(ROLE_COLORS).map(([role, color]) => {
        const count = reading.roles.filter((r) => r === role).length;
        return `<div style="opacity:${count ? 1 : 0.45}"><span style="color:#${color.toString(16).padStart(6, '0')}">●</span> ${t(`role.${role}`)} ${count || ''}</div>`;
      });
      const next = `<b>${t(`posture.${reading.posture}`)}</b>${lines.join('')}`;
      if (next !== shown) root.innerHTML = shown = next;
    },
    dispose: () => root.remove(),
  };
}

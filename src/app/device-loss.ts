import type { WebGPURenderer } from 'three/webgpu';
import { t } from './i18n';
import './device-loss.css';

/** Says so over the page when the GPU is lost, with the reason the browser gives, and offers a reload. */
export function watchDeviceLoss(renderer: WebGPURenderer): void {
  const report = renderer.onDeviceLost;
  let isShown = false;
  renderer.onDeviceLost = (info) => {
    report.call(renderer, info);
    if (isShown) return;
    isShown = true;
    // the mouse has to be free to reach the button
    document.exitPointerLock();
    const notice = document.createElement('div');
    notice.className = 'device-loss';
    notice.setAttribute('role', 'alert');
    const add = <K extends keyof HTMLElementTagNameMap>(name: K, text: string): HTMLElementTagNameMap[K] => {
      const node = document.createElement(name);
      node.textContent = text;
      notice.append(node);
      return node;
    };
    add('h1', t('deviceLoss.title'));
    add('code', [info.api, info.reason, info.message].filter(Boolean).join(' · '));
    add('p', t('deviceLoss.advice'));
    const reload = add('button', t('deviceLoss.reload'));
    reload.type = 'button';
    reload.addEventListener('click', () => location.reload());
    document.body.append(notice);
  };
}

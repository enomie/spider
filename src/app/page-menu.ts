import { createPauseMenu } from './pause-menu';
import type { PageId } from './page-navigation';
import { createMenuButton } from './toolbar';

/** The menu of a page without a toolbar: its button at the top right and the overlay it opens. */
export function createPageMenu(host: HTMLElement, page: PageId): void {
  const menu = createPauseMenu(host, page, () => undefined);
  const button = createMenuButton(menu.toggle, 'navigation.title');
  button.classList.add('page-menu-button');
  host.append(button);
}

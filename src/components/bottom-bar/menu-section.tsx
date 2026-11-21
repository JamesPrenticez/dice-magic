import { ICONS } from "@game-ui";

import { SideTrigger } from "./side-trigger";

/** Opens and closes the game menu (the panel itself is <MenuPanel>, placed by the bar). */
export const MenuSection = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => (
	<SideTrigger
		$area="menu"
		data-ignore-click-away
		onClick={onToggle}
		active={open}
		aria-label="Menu"
		aria-haspopup="menu"
		aria-expanded={open}
		title="Menu"
		icon={ICONS.HamburgerIcon}
	/>
);

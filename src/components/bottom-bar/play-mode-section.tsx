import { ICONS } from "@game-ui";

import { SideTrigger } from "./side-trigger";

/** Not built yet: shown disabled. */
export const AutoplaySection = () => (
	<SideTrigger $area="autoplay" aria-label="Autoplay" title="Autoplay" icon={ICONS.AutoPlayIcon} disabled />
);

/** Not built yet: shown disabled. */
export const TurboSection = () => (
	<SideTrigger $area="turbo" aria-label="Turbo mode" title="Turbo mode" icon={ICONS.SkipIcon} disabled />
);

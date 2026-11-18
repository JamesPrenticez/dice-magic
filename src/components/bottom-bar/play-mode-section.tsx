import { ICONS } from "@game-ui";

import { SideTrigger } from "./side-trigger";

/** Placeholder: does nothing yet. */
export const AutoplaySection = () => (
	<SideTrigger $area="autoplay" aria-label="Autoplay" title="Autoplay" icon={ICONS.AutoPlayIcon} />
);

/** Placeholder: does nothing yet. */
export const TurboSection = () => (
	<SideTrigger $area="turbo" aria-label="Turbo mode" title="Turbo mode" icon={ICONS.SkipIcon} />
);

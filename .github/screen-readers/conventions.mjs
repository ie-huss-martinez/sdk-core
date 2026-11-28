// What a screen reader says, or leaves unsaid, by its own convention: not a
// component's bug, and not expected to change. Each is recorded in ADR 0066,
// with the run that showed it. The scripts' steps name them.

/** VoiceOver's one pairing. */
export const VOICEOVER = ["voiceover-safari"];

/**
 * VoiceOver names a toggle button's state only when it's pressed, as
 * "selected": an unpressed one is "Mute, toggle button", with no "not
 * pressed". So there the step expects the name and the role, and that
 * neither "pressed" nor "selected" is said.
 *
 * @type {import("./steps.mjs").Convention}
 */
export const UNPRESSED_IS_UNSAID = {
  on: VOICEOVER,
  unsaid: ["not pressed"],
  never: ["pressed", "selected"],
  why: "VoiceOver names a toggle's state only when it's pressed.",
};

/**
 * VoiceOver says nothing when the control that has focus changes state or
 * name under it: pressing a toggle is silent, where NVDA says "pressed".
 * The new state is on the item, for whoever reads it again, so the step
 * looks for it there.
 *
 * @param {string[]} unsaid The step's fragments for the new state.
 * @param {string} inItem What VoiceOver's item then says of it.
 * @returns {import("./steps.mjs").Convention}
 */
export function changeIsSilent(unsaid, inItem) {
  return {
    on: VOICEOVER,
    unsaid,
    item: [inItem],
    why: "VoiceOver says nothing when the focused control changes; its item has the new state.",
  };
}

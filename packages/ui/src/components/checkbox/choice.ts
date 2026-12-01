import { createContext, type ReactNode, useContext } from "react";

/**
 * How a {@link Checkbox} or a `Switch` is labelled: with `label`, or with
 * its children. One of the two is required, because the label is the
 * control's accessible name.
 *
 * @public
 */
export type ChoiceLabelProps =
  | {
      /** The visible label, and the control's accessible name. */
      readonly label: ReactNode;
      readonly children?: undefined;
    }
  | {
      /** The visible label, and the control's accessible name. */
      readonly children: ReactNode;
      readonly label?: undefined;
    };

/** What a checkbox group tells the checkboxes inside it. */
export interface CheckboxGroupState {
  /** `true` while the group shows an error. */
  readonly invalid: boolean;
}

export const CheckboxGroupContext = /* @__PURE__ */ createContext<CheckboxGroupState | undefined>(
  undefined,
);

/** The enclosing checkbox group's state, or `undefined` outside one. */
export function useCheckboxGroup(): CheckboxGroupState | undefined {
  return useContext(CheckboxGroupContext);
}

/** Whether a label renders anything a person could read. */
export function hasContent(node: ReactNode): boolean {
  return node != null && node !== false && node !== true && node !== "";
}

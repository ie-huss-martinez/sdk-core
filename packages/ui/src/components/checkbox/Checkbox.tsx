import {
  type ChangeEvent,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
} from "react";
import { CheckIcon, RemoveIcon } from "../../icons/icons.generated.js";
import { warnInDevelopment } from "../../internal/development.js";
import { joinIds } from "../field/field-context.js";
import { useMergedRef } from "../shared/merged-ref.js";
import { cx, type StyleProps, unstyledAttribute } from "../shared/style-props.js";
import { type ChoiceLabelProps, hasContent, useCheckboxGroup } from "./choice.js";

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/**
 * The parts of a checkbox that `classNames` can target.
 *
 * @public
 */
export type CheckboxPart =
  | "root"
  | "control"
  | "input"
  | "box"
  | "indicator"
  | "label"
  | "description";

/**
 * Props every {@link Checkbox} takes. Native input props are passed through
 * to the `<input type="checkbox">`, so it works controlled with `checked`
 * and `onChange`, or uncontrolled with `defaultChecked`, and in forms with
 * `name` and `value`. `className` goes on the element around it.
 *
 * @public
 */
export interface CheckboxBaseProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type" | "children">,
    StyleProps<CheckboxPart> {
  /** Help shown under the label, read after the name. */
  readonly description?: ReactNode;
  /**
   * Shows the checkbox as mixed, neither checked nor unchecked, such as
   * "Select all" while only some items are. It's a state you control: the
   * checkbox stays mixed while it's `true`, whatever the user does, so set it
   * from your own state in `onCheckedChange`. HTML has no attribute for it,
   * so it takes effect once the component runs in a browser.
   */
  readonly indeterminate?: boolean | undefined;
  /** Called with the new checked state as it changes, as well as `onChange`. */
  readonly onCheckedChange?: ((checked: boolean) => void) | undefined;
}

/**
 * Props of {@link Checkbox}: its options, and a label from `label` or its
 * children.
 *
 * @public
 */
export type CheckboxProps = CheckboxBaseProps & ChoiceLabelProps;

/**
 * A native checkbox with its label, for a choice someone confirms, such as
 * consent, or one of several in a `CheckboxGroup`. `indeterminate` shows a
 * mixed state, such as a "Select all" over a partial selection.
 *
 * For a setting that's on or off, use `Switch`.
 *
 * @example
 * ```tsx
 * <Checkbox
 *   label={t("export.includeNotes")}
 *   description={t("export.includeNotesHelp")}
 *   checked={includeNotes}
 *   onCheckedChange={setIncludeNotes}
 * />
 * ```
 *
 * @public
 */
export const Checkbox = /* @__PURE__ */ forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox(
    {
      label,
      children,
      description,
      indeterminate = false,
      onCheckedChange,
      onChange,
      className,
      classNames,
      unstyled,
      ...props
    },
    ref,
  ) {
    const descriptionId = `${useId()}-description`;
    const group = useCheckboxGroup();
    const [input, setRef] = useMergedRef(ref);
    const text = label ?? children;
    if (!hasContent(text) && !props["aria-label"] && !props["aria-labelledby"]) {
      if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
        warnInDevelopment(
          "Checkbox needs a label: pass label or children. Use text from your message catalogue.",
        );
      }
    }

    // HTML has no attribute for the mixed state, so it's the DOM property,
    // set after every render: a click clears it in the browser, and the
    // owner decides whether it stays.
    useEffect(() => {
      if (input.current) {
        input.current.indeterminate = indeterminate;
      }
    });

    const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
      // Kept until the owner's next render says otherwise. Restored first, so
      // an owner that renders at once, such as with flushSync, has the last word.
      event.currentTarget.indeterminate = indeterminate;
      onChange?.(event);
      onCheckedChange?.(event.currentTarget.checked);
    };

    const hasDescription = hasContent(description);
    return (
      <div
        className={cx("hm-checkbox", classNames?.root, className)}
        data-hm-unstyled={unstyledAttribute(unstyled)}
      >
        <label className={cx("hm-checkbox-control", classNames?.control)}>
          <span className={cx("hm-checkbox-box", classNames?.box)}>
            <input
              {...props}
              ref={setRef}
              type="checkbox"
              className={cx("hm-checkbox-input", classNames?.input)}
              aria-describedby={joinIds(
                hasDescription ? descriptionId : undefined,
                props["aria-describedby"],
              )}
              aria-invalid={props["aria-invalid"] ?? (group?.invalid ? true : undefined)}
              onChange={handleChange}
            />
            <span className={cx("hm-checkbox-indicator", classNames?.indicator)} aria-hidden="true">
              <CheckIcon className="hm-checkbox-check" />
              <RemoveIcon className="hm-checkbox-dash" />
            </span>
          </span>
          <span className={cx("hm-checkbox-label", classNames?.label)}>{text}</span>
        </label>
        {hasDescription ? (
          <div
            id={descriptionId}
            className={cx("hm-checkbox-description", classNames?.description)}
          >
            {description}
          </div>
        ) : null}
      </div>
    );
  },
);

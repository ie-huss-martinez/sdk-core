import {
  type ChangeEvent,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useId,
} from "react";
import { warnInDevelopment } from "../../internal/development.js";
import { type ChoiceLabelProps, hasContent } from "../checkbox/choice.js";
import { joinIds } from "../field/field-context.js";
import { cx, type StyleProps, unstyledAttribute } from "../shared/style-props.js";

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/**
 * The parts of a switch that `classNames` can target.
 *
 * @public
 */
export type SwitchPart = "root" | "control" | "input" | "track" | "thumb" | "label" | "description";

/**
 * Props every {@link Switch} takes. Native input props are passed through to
 * the `<input type="checkbox" role="switch">`, so it works controlled with
 * `checked` and `onChange`, or uncontrolled with `defaultChecked`, and in
 * forms with `name` and `value`. `className` goes on the element around it.
 *
 * @public
 */
export interface SwitchBaseProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type" | "role" | "children">,
    StyleProps<SwitchPart> {
  /** Help shown under the label, read after the name. */
  readonly description?: ReactNode;
  /** Called with the new state as it changes, as well as `onChange`. */
  readonly onCheckedChange?: ((checked: boolean) => void) | undefined;
}

/**
 * Props of {@link Switch}: its options, and a label from `label` or its
 * children.
 *
 * @public
 */
export type SwitchProps = SwitchBaseProps & ChoiceLabelProps;

/**
 * A switch for a setting that's on or off, such as "Snap to grid": a native
 * checkbox with `role="switch"`, so screen readers say "on" and "off".
 *
 * Whether the setting applies at once or when a form is saved is yours to
 * decide; say which in the page. For consent, or for one of several choices,
 * use `Checkbox`, which says "checked".
 *
 * @example
 * ```tsx
 * <Switch label={t("view.snap")} checked={snap} onCheckedChange={setSnap} />
 * ```
 *
 * @public
 */
export const Switch = /* @__PURE__ */ forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  {
    label,
    children,
    description,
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
  const text = label ?? children;
  if (!hasContent(text) && !props["aria-label"] && !props["aria-labelledby"]) {
    if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
      warnInDevelopment(
        "Switch needs a label: pass label or children. Use text from your message catalogue.",
      );
    }
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onChange?.(event);
    onCheckedChange?.(event.currentTarget.checked);
  };

  const hasDescription = hasContent(description);
  return (
    <div
      className={cx("hm-switch", classNames?.root, className)}
      data-hm-unstyled={unstyledAttribute(unstyled)}
    >
      <label className={cx("hm-switch-control", classNames?.control)}>
        <span className={cx("hm-switch-track", classNames?.track)}>
          <input
            {...props}
            ref={ref}
            type="checkbox"
            // biome-ignore lint/a11y/useAriaPropsForRole: a native checkbox exposes its own checked state to the switch role; an aria-checked copy could only drift from it.
            role="switch"
            className={cx("hm-switch-input", classNames?.input)}
            aria-describedby={joinIds(
              hasDescription ? descriptionId : undefined,
              props["aria-describedby"],
            )}
            onChange={handleChange}
          />
          <span className={cx("hm-switch-thumb", classNames?.thumb)} aria-hidden="true" />
        </span>
        <span className={cx("hm-switch-label", classNames?.label)}>{text}</span>
      </label>
      {hasDescription ? (
        <div id={descriptionId} className={cx("hm-switch-description", classNames?.description)}>
          {description}
        </div>
      ) : null}
    </div>
  );
});

import { type FieldsetHTMLAttributes, forwardRef, type ReactNode, useId, useMemo } from "react";
import { joinIds } from "../field/field-context.js";
import { cx, type StyleProps, unstyledAttribute } from "../shared/style-props.js";
import { CheckboxGroupContext, hasContent } from "./choice.js";

/**
 * The parts of a checkbox group that `classNames` can target.
 *
 * @public
 */
export type CheckboxGroupPart = "root" | "legend" | "description" | "items" | "error";

/**
 * Props of {@link CheckboxGroup}. Native `fieldset` props are passed through
 * to the root, such as `disabled`, which disables every checkbox inside.
 *
 * @public
 */
export interface CheckboxGroupProps
  extends Omit<FieldsetHTMLAttributes<HTMLFieldSetElement>, "className" | "children">,
    StyleProps<CheckboxGroupPart> {
  /** The visible legend, which names the group. Use text from your message catalogue. */
  readonly label: ReactNode;
  /** Help shown under the legend, such as "Choose at least one". */
  readonly description?: ReactNode;
  /**
   * What's wrong with the choice, such as "Choose at least one channel".
   * While it's set, the group and its checkboxes are marked invalid, and the
   * text is read with the group's name.
   */
  readonly error?: ReactNode;
  /** The checkboxes. */
  readonly children: ReactNode;
}

/**
 * A group of checkboxes under one name: a `<fieldset>` whose `<legend>` is
 * the group's name, with an optional description and error, which screen
 * readers read with it when focus enters the group.
 *
 * An error that appears after the user acts, such as on submit, isn't
 * announced on its own: move focus to the first checkbox, or announce it
 * with `useAnnounce`.
 *
 * @example
 * ```tsx
 * <CheckboxGroup label={t("notify.label")} error={none ? t("notify.pickOne") : undefined}>
 *   <Checkbox label={t("notify.email")} checked={email} onCheckedChange={setEmail} />
 *   <Checkbox label={t("notify.push")} checked={push} onCheckedChange={setPush} />
 * </CheckboxGroup>
 * ```
 *
 * @public
 */
export const CheckboxGroup = /* @__PURE__ */ forwardRef<HTMLFieldSetElement, CheckboxGroupProps>(
  function CheckboxGroup(
    { label, description, error, className, classNames, unstyled, children, ...props },
    ref,
  ) {
    const generated = useId();
    const descriptionId = `${generated}-description`;
    const errorId = `${generated}-error`;
    const hasDescription = hasContent(description);
    const invalid = hasContent(error);
    const state = useMemo(() => ({ invalid }), [invalid]);

    return (
      <fieldset
        {...props}
        ref={ref}
        className={cx("hm-checkbox-group", classNames?.root, className)}
        data-hm-unstyled={unstyledAttribute(unstyled)}
        aria-describedby={joinIds(
          hasDescription ? descriptionId : undefined,
          invalid ? errorId : undefined,
          props["aria-describedby"],
        )}
        aria-invalid={props["aria-invalid"] ?? (invalid ? true : undefined)}
      >
        <legend className={cx("hm-checkbox-group-legend", classNames?.legend)}>{label}</legend>
        {hasDescription ? (
          <div
            id={descriptionId}
            className={cx("hm-checkbox-group-description", classNames?.description)}
          >
            {description}
          </div>
        ) : null}
        <div className={cx("hm-checkbox-group-items", classNames?.items)}>
          <CheckboxGroupContext.Provider value={state}>{children}</CheckboxGroupContext.Provider>
        </div>
        {invalid ? (
          <div id={errorId} className={cx("hm-checkbox-group-error", classNames?.error)}>
            {error}
          </div>
        ) : null}
      </fieldset>
    );
  },
);

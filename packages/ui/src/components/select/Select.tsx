import { type ChangeEvent, forwardRef, type ReactNode, type SelectHTMLAttributes } from "react";
import { ChevronDownIcon } from "../../icons/icons.generated.js";
import { warnInDevelopment } from "../../internal/development.js";
import { useFieldProps } from "../field/field-context.js";
import { cx, type StyleProps, unstyledAttribute } from "../shared/style-props.js";

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/**
 * The parts of a select that `classNames` can target.
 *
 * @public
 */
export type SelectPart = "root" | "control" | "indicator";

/**
 * How tall a {@link Select} is: `medium` (the default), like the other
 * fields, or `small`, like a small button, for toolbars and filters.
 *
 * @public
 */
export type SelectSize = "medium" | "small";

/**
 * Props of {@link Select}. Native select props are passed through to the
 * `<select>`, so it works controlled with `value` and `onChange`, or
 * uncontrolled with `defaultValue`, and in forms with `name`. `className`
 * goes on the element around it. `multiple` and the native `size` aren't
 * taken: a select here is a drop-down of one choice.
 *
 * @public
 */
export interface SelectProps
  extends Omit<
      SelectHTMLAttributes<HTMLSelectElement>,
      "className" | "multiple" | "size" | "children"
    >,
    StyleProps<SelectPart> {
  /**
   * The accessible name, such as "Page size". Leave it out inside a `Field`,
   * or when a visible `<label>` points at the select's `id`, or
   * `aria-labelledby` names it.
   */
  readonly label?: string | undefined;
  /** Defaults to `medium`. */
  readonly size?: SelectSize | undefined;
  /** Called with the new value as it changes, as well as `onChange`. */
  readonly onValueChange?: ((value: string) => void) | undefined;
  /** Replaces the chevron after the value. It's decorative, and draws with `currentColor`. */
  readonly indicator?: ReactNode;
  /** The choices: `<option>` elements, optionally in `<optgroup>`s. */
  readonly children: ReactNode;
}

/**
 * A drop-down of one choice: the browser's own `<select>`, styled like the
 * family's other fields, with its options as children. The list that opens
 * is the platform's, so it works with every keyboard, screen reader and
 * touch screen the way people expect. Inside a `Field`, it takes the field's
 * label, description and error.
 *
 * @example
 * ```tsx
 * <Field label={t("export.pageSize")}>
 *   <Select value={size} onValueChange={setSize}>
 *     <option value="a4">A4</option>
 *     <option value="letter">Letter</option>
 *   </Select>
 * </Field>
 * ```
 *
 * @public
 */
export const Select = /* @__PURE__ */ forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    size = "medium",
    onValueChange,
    onChange,
    indicator,
    className,
    classNames,
    unstyled,
    children,
    ...props
  },
  ref,
) {
  const fieldProps = useFieldProps(props, label);
  if (
    label === undefined &&
    !props["aria-label"] &&
    !props["aria-labelledby"] &&
    fieldProps.id === undefined
  ) {
    if (typeof process !== "undefined" && process.env.NODE_ENV !== "production") {
      warnInDevelopment(
        "Select needs an accessible name: pass label, or put it in a Field. Use text from your message catalogue.",
      );
    }
  }

  const handleChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    onChange?.(event);
    onValueChange?.(event.currentTarget.value);
  };

  return (
    <div
      className={cx(
        "hm-select",
        size === "small" && "hm-select--small",
        classNames?.root,
        className,
      )}
      data-hm-unstyled={unstyledAttribute(unstyled)}
    >
      <select
        {...props}
        {...fieldProps}
        ref={ref}
        aria-label={label ?? props["aria-label"]}
        className={cx("hm-select-control", classNames?.control)}
        onChange={handleChange}
      >
        {children}
      </select>
      <span className={cx("hm-select-indicator", classNames?.indicator)} aria-hidden="true">
        {indicator ?? <ChevronDownIcon />}
      </span>
    </div>
  );
});

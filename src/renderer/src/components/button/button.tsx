import cn from "classnames";
import { forwardRef, useId } from "react";
import { createPortal } from "react-dom";
import { PlacesType, Tooltip } from "react-tooltip";
import { GlassLayer } from "../liquid-glass/glass-layer";

import "./button.scss";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tooltip?: string;
  tooltipPlace?: PlacesType;
  tooltipInPortal?: boolean;
  theme?: "primary" | "outline" | "dark" | "danger" | "cloud";
  /** `small` fits compact rows (list headers, card footers). */
  size?: "medium" | "small";
}

export const Button = forwardRef<HTMLButtonElement, Readonly<ButtonProps>>(
  function Button(
    {
      children,
      theme = "primary",
      size = "medium",
      className,
      tooltip,
      tooltipPlace = "top",
      tooltipInPortal = false,
      disabled,
      ...props
    },
    ref
  ) {
    const id = useId();

    const tooltipProps = tooltip
      ? {
          "data-tooltip-id": id,
          "data-tooltip-place": tooltipPlace,
          "data-tooltip-content": tooltip,
        }
      : {};

    const tooltipElement = tooltip ? <Tooltip id={id} /> : null;
    const isDanger = theme === "danger";

    return (
      <>
        <button
          ref={ref}
          type="button"
          disabled={disabled}
          data-glass-host=""
          className={cn(
            "button",
            `button--${theme}`,
            { "button--small": size === "small" },
            className
          )}
          {...props}
          {...tooltipProps}
        >
          <GlassLayer
            material={isDanger ? "tinted" : "clear"}
            tint={theme === "outline" ? 0.22 : 0.36}
            live={size === "medium"}
            swell={!disabled}
            pull={!disabled && size === "medium"}
            disabled={disabled}
          />
          <span className="button__label">{children}</span>
        </button>

        {tooltipElement && tooltipInPortal
          ? createPortal(tooltipElement, document.body)
          : tooltipElement}
      </>
    );
  }
);

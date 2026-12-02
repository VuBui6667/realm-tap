// The canvas page supplies React 18 as window.React; the kit's JSX (and Radix's)
// goes through this shim instead of bundling a second React.
import * as React from "react";

type Props = Record<string, unknown> | null;
export const Fragment = React.Fragment;
export function jsx(type: React.ElementType, props: Props, key?: React.Key) {
  return React.createElement(type, key === undefined ? props : { ...props, key });
}
export const jsxs = jsx;
export const jsxDEV = jsx;

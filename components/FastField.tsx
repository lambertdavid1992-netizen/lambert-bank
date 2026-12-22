"use client";

import { forwardRef, startTransition, useRef, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "defaultValue"> & {
  value: string;
  onValue: (value: string) => void;
  clean?: (value: string) => string;
};

/** Shows the next letter immediately, then updates the rest of the page. */
const FastField = forwardRef<HTMLInputElement, Props>(function FastField({ value, onValue, clean, ...rest }, ref) {
  const [text, setText] = useState(value);
  const seen = useRef(value);
  if (value !== seen.current) {
    seen.current = value;
    if (value !== text) setText(value);
  }
  return (
    <input
      {...rest}
      ref={ref}
      value={text}
      onChange={(event) => {
        const next = clean ? clean(event.target.value) : event.target.value;
        setText(next);
        if (next === value) return;
        startTransition(() => onValue(next));
      }}
    />
  );
});

export default FastField;

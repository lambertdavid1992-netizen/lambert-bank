/** Money multiplier shown with a double up chevron. */
export function Multiplier({ value }: { value: string | number }) {
  return (
    <span className="whitespace-nowrap">
      <svg
        viewBox="0 0 12 12"
        role="img"
        aria-label="Multiplier"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ display: "inline-block", width: "0.85em", height: "0.85em", marginRight: "0.15em", verticalAlign: "-0.07em", flex: "none" }}
      >
        <path d="M2 6 6 2l4 4M2 10.5l4-4 4 4" />
      </svg>
      {value}
    </span>
  );
}

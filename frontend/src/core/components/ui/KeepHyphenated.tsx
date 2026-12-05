/** Keeps hyphenated words ("1-on-1", "30-minute") on one line, so text never breaks after a hyphen. */
export function keepHyphenated(text: string) {
  return text.split(/(\S*\w-\w\S*)/).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

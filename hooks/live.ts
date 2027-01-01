// A reply that is still being written: which part of its text can be drawn now.

// Finished code and math, and a fence that is still open, so a delimiter inside them opens nothing.
const CLOSED =
  /(?:^|\n)[ \t]*(```|~~~)[\s\S]*?(?:\n[ \t]*\1|$)|`[^`\n]*`|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\)|\\begin\{([a-z]+\*?)\}[\s\S]+?\\end\{\2\}|(?<![\\$\w])\$(?!\s)[^$\n]+?(?<![\s\\])\$(?![\d$])|\*\*(?=\S)(?:(?!\*\*)[^\n])+\*\*/g
// What starts a formula that has no end yet. `$5` is a price once
// something follows it, and an inline formula ends on its own line. Bold text waits for its end in the same way.
const OPEN = /\$\$|\\\[|\\\(|\\begin\{|(?<![\\$\w])\$(?![\s\d$])[^\n]*$|\\$|\$[\d.,]*$|\*+$|\*\*(?=\S)(?:(?!\*\*)[^\n])*$/

/** The text up to a formula or bold text that is not finished yet, so its source never shows. */
export function settled(text: string): string {
  const masked = text.replace(CLOSED, whole => ' '.repeat(whole.length))
  const open = masked.search(OPEN)
  return open < 0 ? text : text.slice(0, open)
}

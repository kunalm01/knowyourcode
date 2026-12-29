/** Plain text in which `backticked` names are shown as code. Nothing else is interpreted. */
export function Prose({ text }: { text: string }) {
  return <>{text.split(/`([^`\n]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>;
}

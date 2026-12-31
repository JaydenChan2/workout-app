/** Our own words, shown whenever pain comes up, whatever the AI says. */
export function PainAdvice({ className = "" }: { className?: string }) {
  return (
    <p role="status" className={`text-lg ${className}`}>
      Stop or swap the exercise that caused it. If the pain continues, see a professional.
    </p>
  );
}

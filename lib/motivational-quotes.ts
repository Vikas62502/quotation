/** Short motivational lines for loaders — solar / sales / craft. */
export const MOTIVATIONAL_QUOTES = [
  "A clear quote today saves a follow-up tomorrow.",
  "Every approved file started as one honest conversation.",
  "Call the lead while the interest is still warm.",
  "Small daily progress fills the installation calendar.",
  "The best quotation is the one the customer understands.",
  "Sunlight is free. A clear proposal is how we earn trust.",
  "One completed metering file is worth ten pending ones.",
  "Write the next step before you leave the screen.",
  "A tidy journey makes the customer feel looked after.",
  "Ask the next question. The file moves when you do.",
  "Good records today are a calm confirmation tomorrow.",
  "Morning calls open the files that close this month.",
  "Precision in the quote builds trust on the rooftop.",
  "Keep the files moving — someone is waiting on you.",
  "One careful follow-up can open the whole day.",
  "Close the loop. Clarity is the best service.",
] as const

export function pickMotivationalQuote(seed = Date.now()): string {
  const index = Math.abs(seed) % MOTIVATIONAL_QUOTES.length
  return MOTIVATIONAL_QUOTES[index]
}

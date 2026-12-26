import type { RedactionSummary } from './types';

/**
 * Redacts personally identifiable information (emails, phone numbers, street addresses,
 * and government/tax ID patterns) from raw resume or LinkedIn text before sending to an LLM.
 */
export function redactPii(inputText: string): {
  redactedText: string;
  summary: RedactionSummary;
} {
  let text = inputText || '';
  const summary: RedactionSummary = {
    emailsRedacted: 0,
    phonesRedacted: 0,
    addressesRedacted: 0,
    idsRedacted: 0,
  };

  // 1. Email addresses
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  text = text.replace(emailRegex, () => {
    summary.emailsRedacted += 1;
    return '[EMAIL_REDACTED]';
  });

  // 2. Phone numbers (international, US/IN/EU dashed/spaced/parenthesized formats)
  const phoneRegex = /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?!\d)/g;
  text = text.replace(phoneRegex, (match) => {
    const digits = match.replace(/\D/g, '');
    // Avoid redacting years like 2020-2024 or short numeric tokens
    if (digits.length < 10 || digits.length > 15) {
      return match;
    }
    summary.phonesRedacted += 1;
    return '[PHONE_REDACTED]';
  });

  // 3. SSN / National ID patterns (e.g. 123-45-6789)
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  text = text.replace(ssnRegex, () => {
    summary.idsRedacted += 1;
    return '[ID_REDACTED]';
  });

  // 4. Street addresses (e.g. "1234 Elm Street", "42B Baker Ave")
  const addressRegex = /\b\d{1,5}\s+[A-Z0-9][A-Za-z0-9\s.-]{2,35}\s+(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Way|Parkway|Pkwy)\b\.?/gi;
  text = text.replace(addressRegex, () => {
    summary.addressesRedacted += 1;
    return '[ADDRESS_REDACTED]';
  });

  return { redactedText: text, summary };
}

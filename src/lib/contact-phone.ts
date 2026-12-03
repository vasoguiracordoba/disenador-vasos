import { getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export const defaultPhoneCountry = "AR";

function internationalNumber(value: string) {
  const input = value.trim().replace(/^00/, "+");
  return input.startsWith("+") ? parsePhoneNumberFromString(input, { extract: false }) : undefined;
}

export function contactPhoneFields(value: string, savedCountry?: string) {
  const saved = savedCountry && isSupportedCountry(savedCountry) ? savedCountry : undefined;
  const possible = internationalNumber(value);
  const parsed = possible?.isPossible() && !possible.ext ? possible : undefined;
  const country = saved && (!parsed || getCountryCallingCode(saved) === parsed.countryCallingCode)
    ? saved : parsed?.country ?? defaultPhoneCountry;
  return { country, number: parsed ? parsed.nationalNumber : value };
}

export function internationalContactPhone(value: string, country: CountryCode) {
  const parsed = parsePhoneNumberFromString(value.trim().replace(/^00/, "+"), { defaultCountry: country, extract: false });
  return parsed?.isPossible() && !parsed.ext && parsed.countryCallingCode === getCountryCallingCode(country) ? parsed.number : undefined;
}

export function isInternationalContactPhone(value: string) {
  const parsed = internationalNumber(value);
  return !!parsed && parsed.isPossible() && !parsed.ext;
}

export function queryContactPhoneFields(value: string) {
  const input = value.trim();
  if (!input || input.length > 30) return;

  const explicitPrefix = /^(?:\+|00)/.test(input) || value.startsWith(" ");
  const parsed = internationalNumber(/^(?:\+|00)/.test(input) ? input : `+${input}`);
  const international = parsed?.country && !parsed.ext
    ? { country: parsed.country, number: parsed.nationalNumber } : undefined;
  if (international && (explicitPrefix || parsed?.isPossible())) return international;

  const domestic = internationalContactPhone(input, defaultPhoneCountry);
  if (domestic && !explicitPrefix) return contactPhoneFields(domestic);
  return international;
}

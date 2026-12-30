/**
 * Apple's app-specific passwords are 16 lowercase letters, shown as
 * xxxx-xxxx-xxxx-xxxx. Returns that form, or null for anything else, such as
 * someone's main Apple Account password. The dashboard checks this before
 * sending, so a main password never leaves the browser; the server checks again.
 */
export function normalizeAppPassword(value: string): string | null {
  const letters = value.replace(/[\s\u2010-\u2015-]/g, "");
  return /^[a-z]{16}$/.test(letters) ? letters.match(/.{4}/g)!.join("-") : null;
}

export const NOT_APP_PASSWORD =
  "That isn’t an app-specific password, so we didn’t use it. Never enter your Apple Account password here. Create an app-specific password at account.apple.com; it looks like abcd-efgh-ijkl-mnop.";

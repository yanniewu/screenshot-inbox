export const MIN_PASSWORD_LENGTH = 10;

export const passwordRules = [
  {
    id: "length",
    label: `At least ${MIN_PASSWORD_LENGTH} characters`,
    test: (password: string) => password.length >= MIN_PASSWORD_LENGTH,
  },
  {
    id: "lower",
    label: "One lowercase letter",
    test: (password: string) => password !== password.toUpperCase(),
  },
  {
    id: "upper",
    label: "One uppercase letter",
    test: (password: string) => password !== password.toLowerCase(),
  },
];

// Returns an error message, or null if the password is valid.
export function getPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password === password.toUpperCase()) {
    return "Password must contain at least one lowercase letter.";
  }
  if (password === password.toLowerCase()) {
    return "Password must contain at least one uppercase letter.";
  }
  return null;
}
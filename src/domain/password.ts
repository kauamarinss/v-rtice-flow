export interface PasswordStrengthChecks {
  minLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
}

export function evaluatePasswordStrength(pwd: string): PasswordStrengthChecks {
  return {
    minLength: pwd.length >= 8,
    hasLetter: /[A-Za-zÀ-ÿ]/.test(pwd),
    hasDigit: /\d/.test(pwd),
  };
}

export function isPasswordStrong(pwd: string): boolean {
  const checks = evaluatePasswordStrength(pwd);
  return checks.minLength && checks.hasLetter && checks.hasDigit;
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;
export const PASSWORD_LENGTH_HINT = `Use ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters for your password.`;

export const getNewPasswordError = (password: string, repeated: FormDataEntryValue | null) => {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return PASSWORD_LENGTH_HINT;
  }
  if (password !== repeated) return "The passwords don’t match.";
  return undefined;
};

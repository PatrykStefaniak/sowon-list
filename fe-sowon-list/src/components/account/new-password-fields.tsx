import { Input } from "@/components/common/input/input";
import { Label } from "@/components/common/label/label";
import {
  PASSWORD_LENGTH_HINT,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/password-fields";

type NewPasswordFieldsProps = {
  idPrefix: string;
  label?: string;
  readOnly: boolean;
};

export const NewPasswordFields = ({
  idPrefix,
  label = "Password",
  readOnly,
}: NewPasswordFieldsProps) => (
  <>
    <div className="grid gap-2">
      <Label htmlFor={`${idPrefix}-password`}>{label}</Label>
      <Input
        id={`${idPrefix}-password`}
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        readOnly={readOnly}
        aria-describedby={`${idPrefix}-password-length`}
      />
      <p id={`${idPrefix}-password-length`} className="muted">
        {PASSWORD_LENGTH_HINT}
      </p>
    </div>
    <div className="grid gap-2">
      <Label htmlFor={`${idPrefix}-repeat-password`}>Repeat password</Label>
      <Input
        id={`${idPrefix}-repeat-password`}
        name="repeatPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        readOnly={readOnly}
      />
    </div>
  </>
);

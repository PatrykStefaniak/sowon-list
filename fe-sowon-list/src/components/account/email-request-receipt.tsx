import { useEffect, useState } from "react";
import { Button } from "@/components/common/button/button";

export type EmailRequest = { email: string; availableAt: number };

type EmailRequestReceiptProps = {
  request: EmailRequest;
  resendLabel: string;
  pending: boolean;
  onResend: () => void;
  onChangeEmail: () => void;
};

const formatCountdown = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${remainder}s`;
  return minutes > 0 ? `${minutes}m ${remainder}s` : `${remainder}s`;
};

export const EmailRequestReceipt = ({
  request: { email, availableAt },
  resendLabel,
  pending,
  onResend,
  onChangeEmail,
}: EmailRequestReceiptProps) => {
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((availableAt - now) / 1000));

  useEffect(() => {
    const tick = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= availableAt) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [availableAt]);

  return (
    <div className="grid gap-3">
      <p className="wrap-anywhere text-sm">{email}</p>
      <Button
        type="button"
        className="btn-neon justify-self-start"
        disabled={pending || remaining > 0}
        onClick={() => {
          if (Date.now() >= availableAt) onResend();
        }}
      >
        {resendLabel}
      </Button>
      {remaining > 0 && (
        <p className="muted" role="timer">
          You can resend in {formatCountdown(remaining)}.
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        className="justify-self-start"
        disabled={pending}
        onClick={onChangeEmail}
      >
        Use another email
      </Button>
    </div>
  );
};

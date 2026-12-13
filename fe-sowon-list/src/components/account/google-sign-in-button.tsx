import { Button } from "@/components/common/button";

export const GoogleSignInButton = ({ onStart }: { onStart?: () => void }) => (
  <Button asChild variant="outline" className="justify-self-start">
    <a href="/api/auth/oauth2/google" onClick={onStart}>
      Continue with Google
    </a>
  </Button>
);

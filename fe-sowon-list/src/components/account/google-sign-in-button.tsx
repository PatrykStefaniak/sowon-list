import { Button } from "@/components/common/button";

export const GoogleSignInButton = () => (
  <Button asChild variant="outline" className="justify-self-start">
    <a href="/api/auth/oauth2/google">Continue with Google</a>
  </Button>
);

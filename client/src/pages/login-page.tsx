import { Link } from "wouter";
import { SignInForm } from "@/components/auth/sign-in-form";
import { Street, StreetTitle, TextLink } from "@/components/app/street";
import { START } from "@/lib/billing";
import { lastWorkplace } from "@/lib/install";

export default function LoginPage() {
  const workplace = lastWorkplace();
  return (
    <Street>
      <SignInForm title={<StreetTitle>Sign in</StreetTitle>}>
        <p>New here? <Link href="/signup" className={TextLink}>{START}</Link></p>
        {workplace && <p>Staff at {workplace}? <Link href={`/org/${workplace}`} className={TextLink}>Your sign-in page</Link></p>}
      </SignInForm>
    </Street>
  );
}

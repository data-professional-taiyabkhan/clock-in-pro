import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Street, StreetTitle } from "@/components/app/street";

export default function NotFound() {
  return (
    <Street name="Closed">
      <StreetTitle text="The page has moved, or the address isn't quite right.">Nothing at this address</StreetTitle>
      <Button asChild size="lg" className="mt-7 self-start"><Link href="/">Go to the start</Link></Button>
    </Street>
  );
}

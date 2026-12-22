import { forwardRef, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./input";

/** A password you can look at while you type it, instead of having to type it twice. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<ComponentProps<"input">, "type">>((props, ref) => {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} ref={ref} type={shown ? "text" : "password"} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="pr-14" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide the password" : "Show the password"}
        className="absolute right-1 top-1/2 grid h-10 w-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {shown ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </span>
  );
});
PasswordInput.displayName = "PasswordInput";

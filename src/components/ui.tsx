import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import type { Locale } from "../../supabase/functions/_shared/input";
import coach from "../assets/coach.webp";

const languageNames: Record<Locale, string> = {
  "en-IN": "English",
  "hi-IN": "हिन्दी",
  "gu-IN": "ગુજરાતી",
  "mr-IN": "मराठी",
  "ta-IN": "தமிழ்",
};

export function LanguageField({
  value,
  onChange,
}: {
  value: Locale;
  onChange: (locale: Locale) => void;
}) {
  return (
    <label className="field">
      Language
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as Locale)}
      >
        {Object.entries(languageNames).map(([code, name]) => (
          <option key={code} lang={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CoachPortrait({ className }: { className?: string }) {
  return (
    <img
      className={className}
      src={coach}
      alt="Illustration of SunoBhai, the FitRaho coach, holding a dumbbell"
      width="1200"
      height="800"
    />
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <h1 tabIndex={-1}>{children}</h1>;
}

export function Action({
  to,
  children,
  secondary = false,
}: {
  to: string;
  children: ReactNode;
  secondary?: boolean;
}) {
  return (
    <Link className={secondary ? "button secondary" : "button"} to={to}>
      {children}
    </Link>
  );
}

export function Sheet({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    heading.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  return (
    <section className="sheet" aria-label={title}>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function RepsField({ defaultValue = 8 }: { defaultValue?: number }) {
  return (
    <label className="field">
      Reps
      <input
        name="reps"
        type="number"
        inputMode="numeric"
        min="1"
        max="100"
        step="1"
        required
        defaultValue={defaultValue}
      />
    </label>
  );
}

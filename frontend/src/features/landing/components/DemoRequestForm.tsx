"use client";

import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/Button";
import { Lift } from "@/features/landing/components/Motion";
import {
  describeSubmitError,
  submitDemoRequest,
} from "@/features/landing/submitDemoRequest";
import {
  validateDemoRequest,
  type DemoRequest,
  type DemoRequestErrors,
} from "@/features/landing/validation";
import { toast } from "@/stores/toast-store";

const EMPTY: DemoRequest = {
  fullName: "",
  phone: "",
  email: "",
  companyName: "",
  message: "",
  website: "",
};

const FIELD_ORDER = ["fullName", "phone", "email"] as const;

const CONTROL =
  "w-full rounded-lg border bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700";

export function DemoRequestForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<DemoRequest>(EMPTY);
  const [errors, setErrors] = useState<DemoRequestErrors>({});
  const [isSending, setIsSending] = useState(false);

  /** Shared props for one control, including the link between a field and its error. */
  function control(name: keyof DemoRequest) {
    const error = errors[name];
    return {
      id: `demo-${name}`,
      name,
      value: values[name],
      readOnly: isSending,
      onChange: (
        event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        const next = { ...values, [name]: event.target.value };
        setValues(next);
        // Once errors are showing, clear each one as soon as it is fixed.
        if (Object.keys(errors).length > 0) {
          setErrors(validateDemoRequest(next));
        }
      },
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? `demo-${name}-error` : undefined,
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSending) return;

    const found = validateDemoRequest(values);
    setErrors(found);
    const firstInvalid = FIELD_ORDER.find((name) => found[name]);
    if (firstInvalid) {
      formRef.current
        ?.querySelector<HTMLInputElement>(`#demo-${firstInvalid}`)
        ?.focus();
      return;
    }

    setIsSending(true);
    try {
      await submitDemoRequest(values);
      setValues(EMPTY);
      toast.success("Thank you. We received your request.");
    } catch (error) {
      toast.error(
        `Your request was not sent. ${describeSubmitError(error)} Your details are still in the form.`,
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-label="Request a demo"
      className="relative flex flex-col gap-5"
    >
      <Field name="fullName" label="Your name" error={errors.fullName}>
        <input
          {...control("fullName")}
          autoComplete="name"
          maxLength={160}
          required
          className={`h-12 ${CONTROL} ${borderFor(errors.fullName)}`}
        />
      </Field>

      <fieldset>
        <legend className="mb-3 text-sm text-slate-600">
          How can we reach you? Phone or email, one is enough.
        </legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="phone" label="Phone" error={errors.phone}>
            <input
              {...control("phone")}
              type="tel"
              autoComplete="tel"
              maxLength={32}
              placeholder="01XXX-XXXXXX"
              className={`h-12 ${CONTROL} ${borderFor(errors.phone)}`}
            />
          </Field>
          <Field name="email" label="Email" error={errors.email}>
            <input
              {...control("email")}
              type="email"
              autoComplete="email"
              maxLength={254}
              placeholder="name@company.com"
              className={`h-12 ${CONTROL} ${borderFor(errors.email)}`}
            />
          </Field>
        </div>
      </fieldset>

      <Field name="companyName" label="Company" optional>
        <input
          {...control("companyName")}
          autoComplete="organization"
          maxLength={200}
          className={`h-12 ${CONTROL} ${borderFor()}`}
        />
      </Field>

      <Field name="message" label="What would you like to see?" optional>
        <textarea
          {...control("message")}
          rows={4}
          maxLength={2000}
          placeholder="For example, how your team tracks leads today"
          className={`py-3 ${CONTROL} ${borderFor()}`}
        />
      </Field>

      <div aria-hidden="true" className="sr-only">
        <label htmlFor="demo-website">Website</label>
        <input {...control("website")} tabIndex={-1} autoComplete="off" />
      </div>

      <Lift>
        <Button
          type="submit"
          isLoading={isSending}
          className="h-12 w-full text-base shadow-lg shadow-blue-700/20"
        >
          {isSending ? "Sending..." : "Request a demo"}
        </Button>
      </Lift>
    </form>
  );
}

function borderFor(error?: string): string {
  return error ? "border-red-600" : "border-field";
}

interface FieldProps {
  name: keyof DemoRequest;
  label: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}

function Field({ name, label, error, optional, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={`demo-${name}`}
        className="text-sm font-medium text-slate-800"
      >
        {label}
        {optional ? (
          <span className="font-normal text-slate-600"> (optional)</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`demo-${name}-error`} className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

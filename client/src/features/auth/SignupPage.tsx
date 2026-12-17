import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Check, Circle, Lock, Mail, User } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Button, BrandLogo, cn, Input, PasswordInput, useToast } from '../../design';
import { ApiError, request } from '../../lib/apiClient';
import { LegalDocumentModal } from '../legal/LegalDocumentModal';
import type { LegalDocumentKind } from '../legal/legalContent';
import { GoogleButton } from './GoogleButton';
import { AcademicProfileFields } from './AcademicProfileFields';
import { setPendingVerifyEmail } from './pendingVerify';
import { signupSchema, type SignupValues } from './schemas';

interface ValidationIssue {
  path?: string;
  message?: string;
}

interface SignupResponse {
  requiresVerification?: boolean;
  email?: string;
  verificationToken?: string;
}

export function SignupPage() {
  const { status, user, setPendingVerification } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const termsCheckboxId = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocumentKind | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      email: '',
      password: '',
      learnerType: 'university',
      country: 'Ghana',
      institutionName: '',
      department: '',
      programme: '',
      level: 'Level 100',
      academicPeriod: 'Semester 1',
      schoolYear: 'SHS 1',
      ageGroup: 'adult_18_plus',
      dateOfBirth: '',
      guardianEmail: '',
      guardianPhone: '',
      acceptTerms: false,
    },
  });

  if (status === 'authenticated') {
    return <Navigate to={user?.emailVerified ? '/' : '/verify-email'} replace />;
  }

  const learnerTypeValue = watch('learnerType', 'university');
  const countryValue = watch('country', 'Ghana') ?? 'Ghana';
  const institutionNameValue = watch('institutionName', '') ?? '';
  const departmentValue = watch('department', '') ?? '';
  const programmeValue = watch('programme', '') ?? '';
  const levelValue = watch('level', '') ?? '';
  const academicPeriodValue = watch('academicPeriod', '') ?? '';
  const ageGroupValue = watch('ageGroup', 'adult_18_plus');
  const passwordValue = watch('password', '');
  const checks = [
    { label: 'At least 8 characters', ok: passwordValue.length >= 8 },
    { label: 'At least one letter', ok: /[A-Za-z]/.test(passwordValue) },
    { label: 'At least one number', ok: /[0-9]/.test(passwordValue) },
  ];

  const onSubmit = async (values: SignupValues) => {
    setServerError(null);
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    try {
      const payload = {
        ...values,
        country: values.country?.trim() || undefined,
        institutionName: values.institutionName?.trim() || undefined,
        department:
          values.learnerType === 'shs' ? undefined : values.department?.trim() || undefined,
        programme: values.programme?.trim() || undefined,
        level: values.level?.trim() || undefined,
        academicPeriod: values.academicPeriod?.trim() || undefined,
        schoolYear:
          values.learnerType === 'shs'
            ? values.level?.trim() || values.schoolYear || 'SHS 1'
            : undefined,
        schoolName:
          values.learnerType === 'shs' ? values.institutionName?.trim() || undefined : undefined,
        dateOfBirth: values.dateOfBirth?.trim() || undefined,
        guardianEmail:
          values.ageGroup === 'under_18' ? values.guardianEmail?.trim() || undefined : undefined,
        guardianPhone:
          values.ageGroup === 'under_18' ? values.guardianPhone?.trim() || undefined : undefined,
        timezone,
      };
      const data = await request<SignupResponse>('/auth/signup', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      const targetEmail = data.email || values.email;
      setPendingVerifyEmail(targetEmail);
      setPendingVerification?.(targetEmail, data.verificationToken);
      toast.show({
        kind: 'success',
        title: 'Verification code sent',
        description: 'Enter the 6-digit code sent to your email.',
      });
      navigate('/verify-email', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_TAKEN') {
          setError('email', { message: 'Email already in use' });
          return;
        }
        if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
          const issues = err.details as ValidationIssue[];
          const termsIssue = issues.find((issue) => issue.path === 'acceptTerms');
          if (termsIssue?.message) {
            setError('acceptTerms', { message: termsIssue.message });
          }
          const firstOther = issues.find((issue) => issue.path !== 'acceptTerms');
          if (firstOther?.message) {
            setServerError(firstOther.message);
          } else if (!termsIssue) {
            setServerError(err.message);
          }
          return;
        }
        setServerError(err.message);
      } else {
        setServerError('Something went wrong. Please try again.');
      }
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <BrandLogo variant="mark" size="md" className="mb-3 lg:hidden" decorative />
        <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-3xl">
          Create your account
        </h1>
        <p className="mt-1 text-sm text-muted">Start learning smarter with LearnSpace.</p>
      </div>

      <GoogleButton label="Sign up with Google" />

      {serverError && (
        <div
          role="alert"
          className="rounded-xl border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <AcademicProfileFields
          compact
          values={{
            learnerType: learnerTypeValue,
            country: countryValue,
            institutionName: institutionNameValue,
            department: departmentValue,
            programme: programmeValue,
            level: levelValue,
            academicPeriod: academicPeriodValue,
          }}
          onChange={(patch) => {
            if (patch.learnerType !== undefined) setValue('learnerType', patch.learnerType);
            if (patch.country !== undefined) setValue('country', patch.country);
            if (patch.institutionName !== undefined)
              setValue('institutionName', patch.institutionName);
            if (patch.department !== undefined) setValue('department', patch.department);
            if (patch.programme !== undefined) setValue('programme', patch.programme);
            if (patch.level !== undefined) {
              setValue('level', patch.level);
              if (
                learnerTypeValue === 'shs' &&
                (patch.level === 'SHS 1' || patch.level === 'SHS 2' || patch.level === 'SHS 3')
              ) {
                setValue('schoolYear', patch.level);
              }
            }
            if (patch.academicPeriod !== undefined)
              setValue('academicPeriod', patch.academicPeriod);
          }}
        />

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-fg">Age confirmation</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['adult_18_plus', '18 or older'],
                ['under_18', 'Under 18'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setValue('ageGroup', val)}
                className={cn(
                  'rounded-full border px-3 py-2 text-xs font-medium transition-colors',
                  ageGroupValue === val
                    ? 'border-primary-600 bg-primary-600/10 text-primary-700 dark:text-primary-300'
                    : 'border-line bg-surface2/50 text-muted hover:text-fg',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {ageGroupValue === 'under_18' ? (
          <div className="space-y-3 rounded-2xl border border-yellow-300/60 bg-yellow-50/50 p-3.5 text-xs dark:border-yellow-500/25 dark:bg-yellow-500/10">
            <p className="font-medium text-fg">
              Parent or guardian permission is required for students under 18. We will email them a
              link to approve your account.
            </p>
            <Input
              label="Parent or guardian email"
              type="email"
              placeholder="parent@example.com"
              className="rounded-full border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] pr-4"
              error={errors.guardianEmail?.message}
              {...register('guardianEmail')}
            />
            <Input
              label="Parent or guardian phone (optional)"
              type="tel"
              placeholder="e.g. 024 000 0000"
              className="rounded-full border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] pr-4"
              error={errors.guardianPhone?.message}
              {...register('guardianPhone')}
            />
          </div>
        ) : null}

        <Input
          label="Full name"
          autoComplete="name"
          placeholder="Awal Sarpong"
          leftIcon={<User className="h-4 w-4" />}
          className="rounded-full border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] pr-4 shadow-sm"
          error={errors.name?.message}
          {...register('name')}
        />

        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@university.edu"
          leftIcon={<Mail className="h-4 w-4" />}
          className="rounded-full border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] pr-4 shadow-sm"
          error={errors.email?.message}
          {...register('email')}
        />

        <div className="space-y-2">
          <PasswordInput
            label="Password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            leftIcon={<Lock className="h-4 w-4" />}
            className="rounded-full border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] shadow-sm"
            error={errors.password?.message}
            {...register('password')}
          />
          <ul className="space-y-1 text-xs" aria-label="Password requirements">
            {checks.map((item) => (
              <li
                key={item.label}
                className={cn(
                  'flex items-center gap-1.5 transition duration-fast',
                  item.ok ? 'text-success' : 'text-muted',
                )}
              >
                {item.ok ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {item.label}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div
            className={cn(
              'flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 transition-colors',
              errors.acceptTerms
                ? 'border-danger/60 bg-danger/5'
                : 'border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))]',
            )}
          >
            <input
              id={termsCheckboxId}
              type="checkbox"
              aria-invalid={Boolean(errors.acceptTerms)}
              aria-describedby={errors.acceptTerms ? `${termsCheckboxId}-error` : undefined}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-line bg-surface accent-primary-600 text-primary-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
              {...register('acceptTerms')}
            />
            <label
              htmlFor={termsCheckboxId}
              className="cursor-pointer select-none text-[13px] leading-relaxed text-fg/90"
            >
              I agree to the{' '}
              <a
                href="/terms-and-conditions"
                onClick={(event) => {
                  if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    event.preventDefault();
                    event.stopPropagation();
                    setActiveLegalDoc('terms');
                  }
                }}
                className="font-medium text-primary-600 underline decoration-primary-300 underline-offset-2 transition-colors hover:text-primary-700 hover:decoration-primary-600 dark:text-primary-400 dark:decoration-primary-500/50 dark:hover:text-primary-300"
              >
                Terms and Conditions
              </a>{' '}
              and{' '}
              <a
                href="/privacy-policy"
                onClick={(event) => {
                  if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    event.preventDefault();
                    event.stopPropagation();
                    setActiveLegalDoc('privacy');
                  }
                }}
                className="font-medium text-primary-600 underline decoration-primary-300 underline-offset-2 transition-colors hover:text-primary-700 hover:decoration-primary-600 dark:text-primary-400 dark:decoration-primary-500/50 dark:hover:text-primary-300"
              >
                Privacy Policy
              </a>
              .
            </label>
          </div>
          {errors.acceptTerms?.message ? (
            <p
              id={`${termsCheckboxId}-error`}
              role="alert"
              className="text-xs font-medium text-danger"
            >
              {errors.acceptTerms.message}
            </p>
          ) : null}
        </div>

        <div className="pt-1">
          <Button
            type="submit"
            size="lg"
            variant="yellow"
            loading={isSubmitting}
            className="h-11 w-full rounded-full text-sm font-bold"
          >
            Create account
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>

      <p className="text-center text-[13px] text-muted">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-medium text-primary-600 transition-colors hover:text-primary-700 hover:underline dark:text-primary-400 dark:hover:text-primary-300"
        >
          Log in
        </Link>
      </p>

      <LegalDocumentModal
        kind={activeLegalDoc}
        onClose={() => setActiveLegalDoc(null)}
        onSwitchDocument={setActiveLegalDoc}
      />
    </div>
  );
}

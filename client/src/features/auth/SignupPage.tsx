import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Check, Circle, Lock, Mail, User } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Button, BrandLogo, cn, Input, PasswordInput, useToast } from '../../design';
import { ApiError, request } from '../../lib/apiClient';
import { LegalDocumentModal } from '../legal/LegalDocumentModal';
import type { LegalDocumentKind } from '../legal/legalContent';
import { BotProtectionWidget } from './BotProtectionWidget';
import { GoogleButton } from './GoogleButton';
import {
  FALLBACK_CATEGORY_CONFIGS,
  INSTITUTION_CATEGORIES,
  requestMissingInstitution,
  searchInstitutions,
  type InstitutionCategory,
} from '../../app/institutionCatalog';
import { SearchableCombobox, type SearchableOption } from '../profile/SearchableCombobox';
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
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestName, setRequestName] = useState('');
  const [requestSending, setRequestSending] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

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
      universityStudyLevel: 'undergraduate',
      institutionId: '',
      institutionName: '',
      programme: '',
      level: '',
      schoolYear: 'SHS 1',
      ageGroup: 'adult_18_plus',
      dateOfBirth: '',
      guardianEmail: '',
      guardianPhone: '',
      acceptTerms: false,
    },
  });

  const learnerTypeValue = watch('learnerType', 'university');
  const universityStudyLevelValue = watch('universityStudyLevel', 'undergraduate');
  const institutionNameValue = watch('institutionName', '') ?? '';
  const programmeValue = watch('programme', '') ?? '';

  const fetchSignupInstitutions = useCallback(
    async (query: string): Promise<SearchableOption[]> => {
      const { items } = await searchInstitutions({
        category: learnerTypeValue,
        q: query,
        limit: 20,
      });
      return items.map((inst) => ({
        id: inst.id,
        value: inst.name,
        label: inst.name,
        sublabel: inst.shortName,
      }));
    },
    [learnerTypeValue],
  );

  if (status === 'authenticated') {
    return <Navigate to={user?.emailVerified ? '/' : '/verify-email'} replace />;
  }
  const levelValue = watch('level', '') ?? '';
  const schoolYearValue = watch('schoolYear', 'SHS 1') ?? 'SHS 1';
  const ageGroupValue = watch('ageGroup', 'adult_18_plus');
  const activeCategoryConfig = FALLBACK_CATEGORY_CONFIGS[learnerTypeValue];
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
      const isShs = values.learnerType === 'shs';
      const isUniversity = values.learnerType === 'university';
      const effectiveAgeGroup = isShs ? values.ageGroup : 'adult_18_plus';
      const payload = {
        name: values.name,
        email: values.email,
        password: values.password,
        acceptTerms: values.acceptTerms,
        learnerType: values.learnerType,
        universityStudyLevel: isUniversity ? values.universityStudyLevel : undefined,
        institutionId: values.institutionId,
        programme: isShs ? values.programme?.trim() || undefined : undefined,
        level: isUniversity
          ? undefined
          : isShs
            ? values.schoolYear || 'SHS 1'
            : values.level?.trim() || undefined,
        schoolYear: isShs ? values.schoolYear || 'SHS 1' : undefined,
        ageGroup: effectiveAgeGroup,
        dateOfBirth: values.dateOfBirth?.trim() || undefined,
        guardianEmail:
          isShs && effectiveAgeGroup === 'under_18'
            ? values.guardianEmail?.trim() || undefined
            : undefined,
        guardianPhone:
          isShs && effectiveAgeGroup === 'under_18'
            ? values.guardianPhone?.trim() || undefined
            : undefined,
        timezone,
        ...(captchaToken ? { captchaToken } : {}),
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
        <div className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-fg">Institution Category</span>
            <select
              aria-label="Institution Category"
              value={learnerTypeValue}
              onChange={(e) => {
                const nextCategory = e.target.value as InstitutionCategory;
                const nextCfg = FALLBACK_CATEGORY_CONFIGS[nextCategory];
                setValue('learnerType', nextCategory);
                setValue('institutionId', '');
                setValue('institutionName', '');
                setValue('programme', '');
                if (nextCategory !== 'shs') {
                  setValue('ageGroup', 'adult_18_plus');
                }
                if (nextCategory === 'university') {
                  setValue('level', '');
                } else if (nextCategory === 'shs') {
                  setValue('schoolYear', 'SHS 1');
                  setValue('level', 'SHS 1');
                } else {
                  setValue('level', nextCfg.defaultLevels[0] ?? '');
                }
              }}
              className="h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none"
            >
              {INSTITUTION_CATEGORIES.map((id) => (
                <option key={id} value={id}>
                  {FALLBACK_CATEGORY_CONFIGS[id].label}
                </option>
              ))}
            </select>
          </label>

          <SearchableCombobox
            label={activeCategoryConfig.institutionLabel}
            value={institutionNameValue}
            allowManualEntry={false}
            onChange={(val) => {
              setValue('institutionName', val);
              setValue('institutionId', '', { shouldValidate: true });
            }}
            onSelectOption={(opt) => {
              setValue('institutionName', opt.value);
              setValue('institutionId', opt.id ?? '', { shouldValidate: true });
            }}
            onRequestMissing={(q) => {
              setRequestName(q);
              setRequestOpen(true);
            }}
            fetchOptions={fetchSignupInstitutions}
            placeholder={`Search and select ${activeCategoryConfig.institutionLabel.toLowerCase()}...`}
            emptyMessage={`No matching ${activeCategoryConfig.institutionLabel.toLowerCase()} found.`}
            error={errors.institutionId?.message}
          />

          {requestOpen ? (
            <div className="space-y-2 rounded-2xl border border-[rgb(var(--glass-border))] bg-surface2/50 p-3 text-xs">
              <p className="font-medium text-fg">
                Request to add your {activeCategoryConfig.institutionLabel.toLowerCase()}
              </p>
              <input
                type="text"
                value={requestName}
                onChange={(e) => setRequestName(e.target.value)}
                placeholder={`Full name of ${activeCategoryConfig.institutionLabel.toLowerCase()}`}
                className="h-9 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-3 text-xs text-fg focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestOpen(false)}
                  className="rounded-full px-3 py-1.5 text-xs text-muted hover:text-fg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={requestSending || requestName.trim().length < 3}
                  onClick={async () => {
                    setRequestSending(true);
                    try {
                      await requestMissingInstitution({
                        category: learnerTypeValue,
                        name: requestName.trim(),
                        requesterEmail: watch('email')?.trim() || undefined,
                      });
                      toast.show({
                        kind: 'success',
                        title: 'Request submitted',
                        description: 'An administrator will review and add this institution.',
                      });
                      setRequestOpen(false);
                    } catch {
                      toast.show({
                        kind: 'error',
                        title: 'Could not submit request',
                        description: 'Please check the institution name and try again.',
                      });
                    } finally {
                      setRequestSending(false);
                    }
                  }}
                  className="rounded-full bg-primary-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {requestSending ? 'Sending...' : 'Submit request'}
                </button>
              </div>
            </div>
          ) : null}

          {learnerTypeValue === 'university' ? (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-fg">University Study Level</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['undergraduate', 'Undergraduate'],
                    ['postgraduate', 'Postgraduate'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setValue('universityStudyLevel', val, { shouldValidate: true })}
                    className={cn(
                      'rounded-full border px-3 py-2 text-xs font-medium transition-colors',
                      universityStudyLevelValue === val
                        ? 'border-primary-600 bg-primary-600/10 text-primary-700 dark:text-primary-300'
                        : 'border-line bg-surface2/50 text-muted hover:text-fg',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {errors.universityStudyLevel?.message ? (
                <p className="px-1 text-xs text-danger">{errors.universityStudyLevel.message}</p>
              ) : null}
            </div>
          ) : learnerTypeValue === 'shs' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-fg">Year of Study</span>
                <select
                  aria-label="Year of Study"
                  value={schoolYearValue}
                  onChange={(e) => {
                    setValue('schoolYear', e.target.value);
                    setValue('level', e.target.value);
                  }}
                  className="h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none"
                >
                  <option value="SHS 1">SHS 1</option>
                  <option value="SHS 2">SHS 2</option>
                  <option value="SHS 3">SHS 3</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-fg">Programme of Study</span>
                <input
                  type="text"
                  list="signup-shs-programmes"
                  aria-label="Programme of Study"
                  value={programmeValue}
                  onChange={(e) => setValue('programme', e.target.value)}
                  placeholder="e.g. General Science"
                  className="h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg placeholder:text-muted shadow-sm focus:border-primary-500 focus:outline-none"
                />
                <datalist id="signup-shs-programmes">
                  {activeCategoryConfig.defaultProgrammes.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </label>
            </div>
          ) : (
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-fg">Year of Study</span>
              <select
                aria-label="Year of Study"
                value={levelValue}
                onChange={(e) => setValue('level', e.target.value)}
                className="h-10 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] px-4 text-sm text-fg shadow-sm focus:border-primary-500 focus:outline-none"
              >
                {activeCategoryConfig.defaultLevels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {learnerTypeValue === 'shs' ? (
          <>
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
                  Parent or guardian permission is required for students under 18. We will email
                  them a link to approve your account.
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
          </>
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

        <BotProtectionWidget onToken={setCaptchaToken} />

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

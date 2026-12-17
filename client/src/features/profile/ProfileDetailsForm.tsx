import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useAuth, type AuthUser } from '../../app/AuthContext';
import { useExperience } from '../../app/experience';
import {
  getInstitutionCategoryConfig,
  INSTITUTION_CATEGORIES,
  type InstitutionCategory,
} from '../../app/institutionCatalog';
import { Button, Card, Input, Textarea, useToast } from '../../design';
import { ApiError, request } from '../../lib/apiClient';
import { AcademicProfileFields } from '../auth/AcademicProfileFields';

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name is required')
    .max(100, 'Name must be 100 characters or fewer'),
  learnerType: z.enum(INSTITUTION_CATEGORIES),
  country: z.string().trim().max(80, 'Country must be 80 characters or fewer'),
  institutionName: z.string().trim().max(150, 'Institution must be 150 characters or fewer'),
  department: z.string().trim().max(120, 'Department must be 120 characters or fewer'),
  studentId: z.string().trim().max(50, 'Student ID must be 50 characters or fewer'),
  programme: z.string().trim().max(120, 'Programme must be 120 characters or fewer'),
  level: z.string().trim().max(30, 'Level must be 30 characters or fewer'),
  academicPeriod: z.string().trim().max(40, 'Academic period must be 40 characters or fewer'),
  bio: z.string().trim().max(500, 'Bio must be 500 characters or fewer'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

function toFormValues(user: AuthUser): ProfileFormValues {
  return {
    name: user.name ?? '',
    learnerType: user.learnerType ?? 'university',
    country: user.country ?? 'Ghana',
    institutionName: user.institutionName ?? user.university ?? user.schoolName ?? '',
    department: user.department ?? '',
    studentId: user.studentId ?? '',
    programme: user.programme ?? '',
    level: user.level ?? user.schoolYear ?? '',
    academicPeriod: user.academicPeriod ?? '',
    bio: user.bio ?? '',
  };
}

export function ProfileDetailsForm() {
  const { user, updateUser } = useAuth();
  const exp = useExperience();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: user ? toFormValues(user) : undefined,
  });

  useEffect(() => {
    if (user) reset(toFormValues(user));
  }, [user, reset]);

  if (!user) return null;

  const bioLength = (watch('bio') ?? '').length;
  const currentLearnerType = (watch('learnerType') ?? 'university') as InstitutionCategory;
  const categoryCfg = getInstitutionCategoryConfig(currentLearnerType);

  const onSubmit = async (values: ProfileFormValues) => {
    setServerError(null);
    try {
      const updated = await request<AuthUser>('/users/me', {
        method: 'PATCH',
        body: {
          name: values.name,
          learnerType: values.learnerType,
          country: values.country || null,
          institutionName: values.institutionName || null,
          university: values.learnerType === 'shs' ? null : values.institutionName || null,
          schoolName: values.learnerType === 'shs' ? values.institutionName || null : null,
          department: categoryCfg.showDepartment ? values.department || null : null,
          studentId: categoryCfg.showStudentId ? values.studentId || null : null,
          programme: values.programme || null,
          level: values.level || null,
          schoolYear: values.learnerType === 'shs' ? values.level || null : null,
          academicPeriod: values.academicPeriod || null,
          bio: values.bio || null,
        },
      });
      updateUser(updated);
      reset(toFormValues(updated));
      toast.show({ kind: 'success', title: 'Profile saved' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Could not save your profile.';
      setServerError(message);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold text-fg dark:text-fg">
        Academic &amp; personal details
      </h2>
      <p className="mt-1 text-sm text-muted dark:text-muted">
        This helps personalize your study workspace and AI tutor context.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="rounded-lg border border-dangerScale-200 bg-dangerScale-50 px-3 py-2 text-sm text-dangerScale-700 dark:border-dangerScale-900/50 dark:bg-dangerScale-900/40 dark:text-dangerScale-300"
          >
            {serverError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Full name" error={errors.name?.message} {...register('name')} />
          {categoryCfg.showStudentId ? (
            <Input
              label={categoryCfg.studentIdLabel}
              placeholder="e.g. 10928374"
              error={errors.studentId?.message}
              {...register('studentId')}
            />
          ) : null}
        </div>

        <AcademicProfileFields
          values={{
            learnerType: currentLearnerType,
            country: watch('country') ?? 'Ghana',
            institutionName: watch('institutionName') ?? '',
            department: watch('department') ?? '',
            programme: watch('programme') ?? '',
            level: watch('level') ?? '',
            academicPeriod: watch('academicPeriod') ?? '',
          }}
          onChange={(patch) => {
            const opts = { shouldDirty: true, shouldValidate: true } as const;
            if (patch.learnerType !== undefined) setValue('learnerType', patch.learnerType, opts);
            if (patch.country !== undefined) setValue('country', patch.country, opts);
            if (patch.institutionName !== undefined)
              setValue('institutionName', patch.institutionName, opts);
            if (patch.department !== undefined) setValue('department', patch.department, opts);
            if (patch.programme !== undefined) setValue('programme', patch.programme, opts);
            if (patch.level !== undefined) setValue('level', patch.level, opts);
            if (patch.academicPeriod !== undefined)
              setValue('academicPeriod', patch.academicPeriod, opts);
          }}
        />

        <div>
          <Textarea
            label="Bio"
            rows={4}
            placeholder={`Tell us what you are studying or your goals this ${exp.labels.term.toLowerCase()}...`}
            error={errors.bio?.message}
            {...register('bio')}
          />
          <p className="mt-1 text-right text-xs text-muted dark:text-muted">{bioLength}/500</p>
        </div>

        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

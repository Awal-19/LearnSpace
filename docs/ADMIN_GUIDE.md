# LearnSpace Admin Dashboard Guide

This guide explains how to access and use each page of the LearnSpace Admin Console (`/admin`).

## Access & Roles

- **Roles:** `student` (default), `admin`, `super_admin`.
- **Server enforcement:** Every `/api/admin/*` endpoint requires a verified account with `admin` or `super_admin` role (`requireAdmin`), and role changes require `super_admin` (`requireSuperAdmin`).
- **Sessions & 2FA:** Admin access tokens expire after 5 minutes and refresh sessions after 4 hours. Admins with `twoFactorEnabled = true` must enter a 6-digit email OTP at sign-in (`/api/v1/auth/admin-2fa/verify`).
- **Creating the first admin:** Set `ADMIN_EMAIL` in `server/.env` (or your host environment) and run `npm run admin:seed -w server`.

---

## Pages

### 1. Overview (`/admin`)

- **KPI Stat Cards:** Total users, new sign-ups (today / 7d / 30d), active users (DAU / WAU / MAU), verified vs. unverified users, total AI messages, uploads, notes, quizzes taken, and documents processed.
- **Charts:** Sign-ups over time, daily active users, AI messages per day, uploads per day, and most active courses/features. Supports `7d`, `30d`, `90d`, and `custom` date ranges.
- **Live Panels:** Recent sign-ups, recent server errors, and system health status (API, database, email, AI provider).

### 2. Users (`/admin/users` & `/admin/users/:userId`)

- **Directory:** Searchable, sortable, paginated table with filters for role, verification, status (`active` / `suspended`), sign-up date, and sign-in method (`email` / `google`).
- **Bulk actions:** Export selected users to CSV or suspend multiple accounts at once.
- **User Detail:** View profile, programme/level, sign-up & last-active timestamps, usage stats (AI messages, uploads, notes, quizzes, study hours, streak), and recent activity timeline.
- **Actions:** Suspend/reactivate (with reason), force logout (revokes all refresh tokens), resend verification email, trigger password reset, change role (`super_admin` only), or permanently delete account (cascade delete with confirmation).

### 3. AI Usage (`/admin/ai-usage`)

- **Metrics:** Total requests, input/output tokens, estimated USD cost per day/month, average response latency, error rate, feature breakdown (`chat`, `document_qa`, `question_gen`), and top users by usage.
- **Cost Alerts:** Visual alert banner when today's estimated AI spend exceeds the configured `dailyCostAlertUsd` threshold.
- **Live Limits:** Edit global `dailyMessageLimit`, `maxUploadBytes`, `dailyUploadQuota`, and `dailyCostAlertUsd` — changes save to `app_settings` and take effect immediately.

### 4. Content & Moderation (`/admin/content`)

- **Conversations (Privacy-Aware):** Lists conversation metadata only (user, timestamp, message count, estimated tokens) by default. Viewing message text requires typing a moderation reason, which is recorded in `audit_logs`.
- **Flagged Content Queue:** Review messages flagged by users or the system; dismiss, warn, or suspend the offending user.
- **Uploads & Documents:** View total storage used and manage uploaded chat attachments and study documents (with audited inspection and delete).

### 5. Learning (`/admin/learning`)

- Totals and trends for quizzes, flashcard decks, notes, planner tasks, and study hours, plus average quiz scores, completion rates, most popular courses, and student programme/level breakdown.

### 6. Announcements (`/admin/announcements`)

- Create and schedule announcements targeted to `all` users, a specific `programme`, or a `level`, with optional email delivery.
- Toggle **Maintenance Mode** with a custom banner message shown to all students.

### 7. Feedback (`/admin/feedback`)

- Review bug reports, suggestions, and abuse reports submitted from the student Feedback widget.
- Update status (`new`, `in_progress`, `resolved`), save internal admin notes, and reply directly by email.

### 8. Audit Log (`/admin/audit-log`)

- Immutable, searchable, filterable log of all admin actions (actor, action, target, reason, IP, timestamp) with one-click CSV export.

### 9. System (`/admin/system`)

- **System Health:** Live checks for API, PostgreSQL, email service, AI provider, and file storage, plus app version.
- **Login History:** Successful and failed logins with `suspicious` activity flags.
- **Error Log:** Recent server errors with timestamp, route, HTTP status, and error message.

### 10. Settings (`/admin/settings`)

- Configure `appName`, `supportEmail`, feature toggles (`featureChat`, `featureUploads`, `featureDocuments`, `featureSignups`), rate/upload limits, and allowed file types.

### 11. Reports (`/admin/reports`)

- Generate background export jobs for **Users**, **Usage**, **AI Costs**, **Feedback** (CSV), and **Overview Report** (PDF), with optional date range filters and audit logging.

## Verification & Email Deliverability Tools

- **Resend verify:** On a user's detail page, click **Resend verify** to send a fresh 6-digit OTP (returns masked email; never reveals the code).
- **Mark verified:** For students who cannot receive email, click **Mark verified**, enter a reason, and confirm step-up authentication (recorded in Audit Logs).
- **Delivery Visibility:** The user detail page displays **Last Email Delivery** (`sent`/`failed` + provider), and **System Health** surfaces recent failed email provider errors.

## Community Moderation & Exam Controls

- **Moderation Queue:** In **Admin -> Content & Moderation -> Community Moderation**, review reported posts, replies, messages, resources, and users; apply `dismiss`, `hide`, `mute`, or `suspend` (all logged to `moderation_actions` and `audit_logs`).
- **Safety & Exam Controls:** Toggle `featureCommunity`, manage `bannedWords`, enable the **Exam-Period Integrity Notice**, or pause question posting for specific course slugs.

## SHS & Child-Safety Administration

- **User Filters:** Filter users in **Admin -> Users** by `learnerType` (`University` vs `SHS (Ghana)`) and `consentStatus`.
- **SHS & Safety Dashboard (`/admin/shs`):** View SHS vs University counts, guardian consent status counts (`pending`, `given`, `withdrawn`), toggle `featureShsSignups` and `featureShsCommunity` independently of university users, manage SHS banned words and the official syllabus source citation, review priority `ShsModerationFlag` items, and add/retire `SubjectCatalogue` subjects and `SubjectTopic` items (all audit-logged).

## Topic Lessons & Review Workflow (Admin)

- **Lessons Panel (`/admin/shs`):** View every syllabus topic's lesson status (`MISSING`, `DRAFT`, `REVIEWED`, `APPROVED`), opens count, and completions; approve lessons, regenerate individual lessons, bulk-generate missing lessons per subject, and resolve student mistake reports.

## Community Videos Administration (`/admin/videos`)

- **Feature Switches:** Turn Community Videos on or off separately for **University** (`featureVideosUniversity`) and **SHS** (`featureVideosShs`) in the page header.
- **Quota & Cache Monitoring:** View today's live search budget (`videoDailySearchBudget`, default 60 calls/day), total API units used (Pacific Time reset), and cache hit rate. An automatic warning banner and audit log (`videos.quota_80_warning`) trigger at **80%** usage; at **100%**, live search pauses automatically while curated and cached videos remain available.
- **Curated Sources:** Attach trusted YouTube channels or playlists to a university course name (normalised across universities) or an SHS subject. Review student-suggested channels (`pending`), approve, block, or trigger an immediate `Sync`.
- **Reports & Global Hide:** Review student reports in the **Reports** tab with one-click **Dismiss**, **Hide for everyone**, or **Block channel** actions. Every action writes to `audit_logs`.
- **Blocklist & Coverage:** Block specific YouTube channel IDs or outbound domains in **Blocklist**, and inspect **Coverage & Popular** to see which SHS subjects or popular university courses still need curated channels.

## Live Study Rooms Console (`/admin/live-rooms`)

Administrators with `can_moderate_content` can monitor and control live voice and video study rooms from **Admin → Live Rooms**. Every administrative action is recorded in the **Audit Log**.

- **Environment Setup (Railway → `learnspace-api` → Variables):**
  - Recommended (**LiveKit Cloud** or self-hosted LiveKit): set `RTC_PROVIDER=livekit`, `LIVEKIT_URL=wss://<project>.livekit.cloud`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
  - Alternative (**Daily.co**): set `RTC_PROVIDER=daily`, `DAILY_API_KEY`, and `DAILY_DOMAIN=<subdomain>.daily.co`.
  - Local dev / automated tests without provider keys: `RTC_PROVIDER=mock`.
- **Feature Switches:** Toggle **University Voice**, **University Video (Cameras)**, **University Screen Share**, **SHS Voice**, and **SHS Video** independently. Turning off University Video or Screen Share disables cameras/screen sharing immediately while keeping voice study rooms open. SHS switches default to **Disabled** and remain completely independent of University settings.
- **Audio vs Video Usage, Cost & Auto-Pause Caps:** View monthly audio vs video participant-minutes, estimated USD cost, per-user daily video limits (`45 min/day` default), and progress toward `roomMonthlyVideoMinutesCap` (`6,000` video mins/month default) and `roomMonthlyMinutesCap` (`25,000` total mins/month). At **80%** of the monthly video allowance, admins receive an alert; at **100%**, new **video pauses automatically while voice stays active**.
- **Moderation Actions:** Inspect active rooms and participants, click **End room** (disconnects everyone immediately), review in-room **Room Safety Reports** (including group, timestamp, and active participant snapshot), and **Suspend from rooms** (disconnects and blocks a user from live rooms for a set duration).

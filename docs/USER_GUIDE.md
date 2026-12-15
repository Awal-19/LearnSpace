# LearnSpace User Guide

LearnSpace is a calm, all-in-one academic workspace for university students.

## 1. Getting Started

- **Sign up** with your email and password (accepting Terms & Privacy Policy) or click **Continue with Google** if configured.
- **Verify your email** using the 6-digit OTP code sent to your inbox to access the workspace, including the **AI Study Assistant**, **Study from Documents**, **AI Revision Plans**, **AI Flashcard/Quiz Generators**, and **Email Reminders**.
- Forgot your password? Use **Forgot password** on the login page to receive a reset link.

## 2. Dashboard & Progress Analytics (`/`)

- **Daily summary:** One unified view showing today's study hours, completed/open tasks, due flashcards, next scheduled class, and next upcoming exam.
- **Progress Analytics:** Switch between `7 days`, `30 days`, and `Semester` to inspect study time per course, quiz scores over time, flashcard reviews & accuracy, completed tasks, and your **Best study hours** (computed from real focus logs in your local timezone).
- **Weak topics to revise:** Topics scoring below `75%` across flashcards, quizzes, or document practice surface one-click **Revise this · Flashcards** and **Revise this · Quiz** actions.

## 3. Courses (`/courses`)

- Create active academic courses with course codes, color tags, credits, semester, and instructor details, or archive completed terms.
- Open any course to view its linked notes, study documents, planner tasks, timetable classes, upcoming exams, flashcard decks, quizzes, AI tutor chats, and focus sessions.
- Deleting a course lets you either **Unassign items** (preserve work without a course) or **Delete linked content**.

## 4. AI Study Assistant (`/chat` — AWAL)

- Start a new chat or search, rename, filter by course, and delete past conversations.
- **Maths & Science Formatting:** AWAL solves problems step by step with KaTeX-rendered equations (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, chemistry `\ce{...}`, matrices, integrals, and tables), a **Check your answer** verification step, and a **Copy LaTeX** button on display equations.
- **Pinned Composer & Scrolling:** The input bar stays pinned at the bottom (keyboard-aware on mobile) with auto-grow up to 5 lines. Scrolling up pauses auto-scroll and reveals a **Scroll to bottom** button. On desktop, `Enter` sends (`Shift+Enter` adds a newline); on mobile, `Enter` adds a newline and the Send button submits.
- Attach up to 5 images (camera capture or upload) or documents (`PDF`, `DOCX`, `PPTX`, `TXT`, `CSV`).
- Use **Quick actions** (`Explain simply`, `Give an example`, `Quiz me`, `Summarize`) when the chat is empty or the input is focused, **Continue** if a response stops early, or **Stop** streaming at any time.

### Assistant Mobile & Desktop Manual QA Checklist

- [ ] **iPhone Safari** (portrait & landscape, light & dark): keyboard open/closed keeps composer visible above keyboard; no horizontal page zoom; display equations scroll horizontally inside cards.
- [ ] **Android Chrome** (portrait & landscape, light & dark): `interactive-widget=resizes-content` keeps composer & latest message visible when keyboard opens; `Enter` inserts newline.
- [ ] **Desktop Chrome** (light & dark): `Enter` sends, `Shift+Enter` adds newline, focus stays in input; scrolling up pauses auto-scroll and shows floating **Scroll to bottom** button with unread dot.
- [ ] **Slow connection**: incomplete streaming math buffers cleanly without flashing raw broken delimiters; **Stop** and **Continue** work smoothly.

## 5. Study from Documents (`/documents`)

- Upload past question papers, lecture slides, or handwritten/printed photos.
- **Mode 1 — Answer Past Questions:** Detect individual questions, stream worked solutions, marking schemes, or concise answers (optionally grounded in your course notes), refine follow-ups, save to Notes, or export as PDF/DOCX.
- **Mode 2 — Generate Practice Questions:** Generate MCQ, True/False, short answer, essay, fill-in-the-blank, calculation, or flashcard sets by scope/difficulty, submit attempts for automated marking + weak-topic feedback, and save to your Flashcard/Quiz library.

## 6. Notes (`/notes`)

- Organize rich Markdown notes by course with full-text search and live preview.
- Click **Summarize with AI** on any note with at least 50 characters, or turn a note directly into flashcards or a practice quiz.

## 7. Timetable (`/timetable`)

- Build your weekly class schedule (lecture, lab, tutorial, seminar) with Day and Week views.
- Automatic clash detection warns/blocks overlapping slots on the same day, and local-timezone class reminders notify you before class starts.

## 8. Exams & AI Revision Plans (`/exams`)

- Track midterms, finals, quizzes, and practicals with live countdown cards, venues, weight percentages, and exam topics.
- Generate an **AI Revision Plan** per exam, review and edit sessions before saving, sync sessions directly to your Study Planner, or reschedule missed sessions automatically.

## 9. Study Planner & Focus Timer (`/planner`, `/focus`)

- **Planner:** Manage `Today`, `Upcoming`, `Overdue`, and `Done` tasks linked to courses, with priorities and local-timezone reminders (`Notification Bell` + optional email).
- **Focus Timer:** Run Focus, Short Break, and Long Break Pomodoro intervals linked to a course or task; completed sessions feed your daily hours, best study hours, and study streak.

## 10. Flashcards SM-2 & Quizzes (`/study`)

- **Flashcards (SM-2 Spaced Repetition):** Create decks manually, import via CSV, or generate decks from notes, documents, or weak topics. Attach optional diagram images to cards, review due cards using keyboard shortcuts (`Space` flip, `1`–`4` rating) or swipe gestures (`Again`, `Hard`, `Good`, `Easy`), and track due counts from the sidebar and dashboard.
- **Quizzes:** Generate multiple-choice quizzes from notes or topics, take timed/untimed assessments with per-question explanations, and track accuracy trends.

## 11. GPA & Grades Calculator (`/grades`)

- Auto-initializes with a customizable **University 4.0 Scale** (plus `4.0 +/-`, `5.0`, and custom grading scale presets).
- Log course grades across semesters, mark retakes (using `latest` or `highest` policy) or `0-credit` / excluded pass-fail courses, inspect your semester-by-semester GPA/CGPA trend chart, and use the **What do I need?** target planner to check achievable CGPA goals.

## 12. Profile, Settings & Data Export (`/profile`, `/settings`)

- Customize your academic profile or design a custom avatar in Profile.
- Configure theme (`system`, `light`, `dark`), IANA timezone, class/exam/task notification lead times, and Pomodoro durations in Settings.
- Use **Data & Privacy → Export my data** to download a complete JSON archive (`learnspace-export-YYYY-MM-DD.json`), or permanently delete your account (which removes uploaded files and scrubs login history PII).

## Email Verification Requirement

- Every new account must verify its email with the 6-digit code sent after signup before accessing the dashboard, notes, documents, planner, or AWAL AI chat.
- If you entered the wrong email address, click **Change email** on the verification screen to update it and receive a new 6-digit code.

## First-Time Welcome & Getting Started

- On your first verified visit, the Dashboard greets you with **"Welcome to LearnSpace"** and a **Getting Started** checklist (`Add a course`, `Create your first note`, `Upload a document`, `Ask AWAL a question`, `Plan a task`) that completes automatically as you use the app, or can be dismissed with **Hide**.
- On subsequent sessions, LearnSpace welcomes you back with time-of-day context (and a special **"Good to see you again"** greeting after 30+ days away).

## Course Community & Study Groups

- **Ask & Answer:** Open **Community** in the sidebar to view communities for each of your courses. Click **Ask a question**, optionally try **Ask AWAL first** for an instant AI explanation, and post to your classmates (anonymously if preferred).
- **Study Groups:** Create public or invite-only study groups, chat in real time (mention `@AWAL` for group AI help), share tasks that sync to your Planner, and start a 25-minute Focus timer together.
- **Share Safely:** Share read-only note copies or safe study links, and report or block any abusive content. Manage notification preferences in **Settings**.

## Ghanaian SHS & WASSCE Mode

- **Choosing SHS Mode:** Select **SHS student (Ghana)** during sign-up (or switch later in **Settings -> Learner Type & Academic Profile**). Your existing courses/subjects remain intact.
- **Guardian Consent (Under 18):** Students under 18 enter a parent/guardian email so their guardian can approve the account. Accounts stay locked until approved, and guardians can withdraw consent at any time.
- **Subjects & Syllabus Topics:** Open **Subjects -> Pick SHS Subjects** to tick core and elective NaCCA/GES subjects or add custom subjects.
- **AWAL (SHS Mode):** Your AI tutor automatically uses clear, step-by-step explanations with Ghanaian examples aligned to the SHS syllabus and WASSCE style.
- **WASSCE Exam Prep:** Open **Exams & Revision -> WASSCE Prep** to take timed original Objective (Paper 1) or Theory/Essay (Paper 2) mock exams, review weak topics, and launch **Revise this topic** in AWAL.

### SHS Home & Navigation Highlights

- **SHS Navigation:** Home, Subjects, Assistant (`AWAL` in SHS mode with `Test me`), Notes, Handouts, Exam Prep (WASSCE), Planner, Focus, Study, SHS Spaces, and More. University-only GPA/CGPA and credit-hour tools are hidden.
- **SHS Home Widgets:** Includes your WASSCE countdown ring, My Subjects tiles with syllabus progress, Today's Study Plan with quick add, Daily Challenge streak, Weak Topics with **Revise this**, and milestone badges.

## Reading Topic Lessons (SHS)

- Open any SHS subject and **tap a topic** to read the full structured lesson (objectives, explanations, key terms, Ghanaian examples, worked examples, common mistakes, and 5-question Check Yourself).
- Use **A-/A+** to adjust text size, **Read aloud** (with play/pause/speed), **Save to my notes**, **Make flashcards from this lesson**, **Take a quiz on this topic**, or **Report a mistake**.

## Community Videos (`/community/videos`)

- **Videos Tab (SHS: Learn):** Open **Community → Videos** (or **Learn** for SHS) to browse educational videos matched to your courses or subjects.
- **Planned Courses (University):** On the **Courses** page, check **Course I will study later (Planned)** when adding or editing a course to include its videos in your feed without adding it to your timetable or GPA.
- **Filtering & Search:** Filter by course/subject chip (or **All**) and search within the selected course. SHS accounts see only admin-approved channels and playlists with strict safety filtering.
- **Watch Page:** Videos load only when you tap play. You can **Save for later**, **Share to a study group**, take **My notes** with optional timestamps (automatically saved to **Notes** under that course), **Report** a video, or **Ask AWAL** (using only the video title, description, and your notes — AWAL cannot watch videos).

### Watch Page Focus Layout & Classmate Privacy

- **Focus Layout:** Opening a video collapses the Community sidebar into a slim icon rail and hides the right social rail so the 16:9 player, **My notes**, and **Up next** have full room. Use **Theatre mode** (or press `t`) to expand the player across the full width.
- **Notes & Timestamps:** Open the **My notes** tab (or press `n`), tap **Add timestamp** to capture the current playback time, and click any saved timestamp pill to jump back to that exact second. Drafts auto-save locally while you type.
- **Classmate Privacy:** **Suggested Students** is off by default (`Let classmates find me` in Settings), displays first name and last initial only, and is never shown on SHS accounts.

## Live Voice & Video Study Rooms

Study group members can talk and study together directly inside any enabled study group space:

1. **Pre-join preview & joining:** Open your study group and click **Start study room** (or **Join study room**). Accept the first-join community rules (camera use is always optional), then preview your camera and live microphone level meter, pick your microphone/speaker/camera devices, and click **Join room** or **Join audio-only**. Both mic and camera start **OFF** by default.
2. **Unified Participant Tiles & Layouts:** Every participant has a tile showing their avatar + speaking ring (camera off) or live video (camera on). Switch between **Grid** (default) and **Speaker** views, **Pin** any tile, or minimize your self-view. On phones, the room opens full-screen with up to 4 tiles + a swipeable strip for extra members and a front/back **Flip** camera button.
3. **No recording by design:** Every room displays **"This room is not recorded · Do not record without consent"**. LearnSpace never records audio/video or stores transcripts.
4. **Controls Bar & Study Together:** Use the bottom thumb-friendly bar (**Mic**, **Camera**, **Share screen**, **Raise hand**, **People**, **Chat**, **Leave**) plus the shared **Study together (25m)** focus timer while group chat stays available on the side.
5. **Keep browsing with the Mini-Bar:** Navigate to Notes, Study, Documents, or Planner while staying connected — the floating mini-bar shows who is speaking with one-tap **Mute** and **Leave** controls.
6. **Low-Bandwidth & Screen Share (University groups):** Camera defaults to **360p @ 15 fps** (up to **720p** on Wi-Fi only) with adaptive streaming, simulcast, and off-screen tile pausing. Up to 8 people can have cameras on at once (extra members join audio-only automatically). Toggle **Data saver** or **Audio only** anytime; weak connections pause video automatically (`"Your connection is weak, video paused"`). One person can share their screen at a time with a clear **"You are sharing your screen"** banner and Stop button.
7. **Scheduled Study Sessions:** Schedule upcoming group sessions with a date, time, course, and reminder. Upcoming sessions appear in your **Study Planner** and send reminder notifications with a one-tap **Join room** link.
8. **Safety & Moderation:** Report or block any participant directly from their tile (no video content is ever stored). Group owners and moderators can mute a participant, turn off their camera, stop their screen share, remove/ban them, lock the room, or end it for everyone.
9. **Future Enhancement Note:** Real-time live captions (speech-to-text) are planned as a later optional add-on once low-cost streaming STT fits the monthly study-room budget.

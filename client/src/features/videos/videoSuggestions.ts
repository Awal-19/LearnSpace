export interface VideoSuggestion {
  label: string;
  subject: string;
  keywords?: string[];
}

const BLOCKED_SUGGESTION_RE =
  /\b(movie|film|trailer|music\s+video|lyric|lyrics|song|album|tv\s+series|netflix|comedy\s+skit|celebrity|gossip|prank|gameplay|fortnite|gta|avengers|drake|wizkid|burna\s+boy)\b/i;

/**
 * Curated strictly-educational autocomplete index covering JHS, SHS, WASSCE, BECE,
 * and university core academic topics. No entertainment entries permitted.
 */
export const EDUCATIONAL_SUGGESTIONS: ReadonlyArray<VideoSuggestion> = [
  // Mathematics
  { label: 'Simultaneous Equations', subject: 'Mathematics' },
  { label: 'Simple Interest', subject: 'Mathematics' },
  { label: 'Significant Figures', subject: 'Mathematics' },
  { label: 'Quadratic Equations', subject: 'Mathematics' },
  { label: 'Linear Equations', subject: 'Mathematics' },
  { label: 'Algebraic Expressions', subject: 'Mathematics' },
  { label: 'Indices and Logarithms', subject: 'Mathematics' },
  { label: 'Surds and Radicals', subject: 'Mathematics' },
  { label: 'Set Theory and Venn Diagrams', subject: 'Mathematics' },
  { label: 'Number Bases', subject: 'Mathematics' },
  { label: 'Fractions, Decimals and Percentages', subject: 'Mathematics' },
  { label: 'Percentage', subject: 'Mathematics' },
  { label: 'Ratio and Proportion', subject: 'Mathematics' },
  { label: 'Mensuration and Surface Area', subject: 'Mathematics' },
  { label: 'Circle Theorems', subject: 'Mathematics' },
  { label: 'Trigonometry Basics', subject: 'Mathematics' },
  { label: 'Sine and Cosine Rule', subject: 'Mathematics' },
  { label: 'Coordinate Geometry', subject: 'Mathematics' },
  { label: 'Vectors and Scalars', subject: 'Mathematics' },
  { label: 'Matrices and Determinants', subject: 'Mathematics' },
  { label: 'Differentiation and Calculus', subject: 'Mathematics' },
  { label: 'Integration Basics', subject: 'Mathematics' },
  { label: 'Probability', subject: 'Mathematics' },
  { label: 'Statistics and Mean Median Mode', subject: 'Mathematics' },
  { label: 'Sequences and Series', subject: 'Mathematics' },
  { label: 'Compound Interest', subject: 'Mathematics' },
  { label: 'Direct and Inverse Variation', subject: 'Mathematics' },
  { label: 'Bearings and Scale Drawing', subject: 'Mathematics' },
  { label: 'Pythagoras Theorem', subject: 'Mathematics' },
  { label: 'Standard Form', subject: 'Mathematics' },

  // Physics
  { label: 'Physics', subject: 'Physics' },
  { label: 'SI Units in Physics', subject: 'Physics' },
  { label: 'Simple Machines', subject: 'Physics' },
  { label: 'Newton’s Laws of Motion', subject: 'Physics' },
  { label: 'Kinematics and Motion Graphs', subject: 'Physics' },
  { label: 'Projectile Motion', subject: 'Physics' },
  { label: 'Work, Energy and Power', subject: 'Physics' },
  { label: 'Momentum and Impulse', subject: 'Physics' },
  { label: 'Pressure in Fluids', subject: 'Physics' },
  { label: 'Hooke’s Law and Elasticity', subject: 'Physics' },
  { label: 'Waves and Sound', subject: 'Physics' },
  { label: 'Light and Reflection', subject: 'Physics' },
  { label: 'Refraction and Lenses', subject: 'Physics' },
  { label: 'Ohm’s Law and Circuits', subject: 'Physics' },
  { label: 'Electricity and Magnetism', subject: 'Physics' },
  { label: 'Electromagnetic Induction', subject: 'Physics' },
  { label: 'Heat and Temperature', subject: 'Physics' },
  { label: 'Specific Heat Capacity', subject: 'Physics' },
  { label: 'Thermodynamics', subject: 'Physics' },
  { label: 'Radioactivity and Nuclear Physics', subject: 'Physics' },
  { label: 'Semiconductors and Diodes', subject: 'Physics' },
  { label: 'Circular Motion and Gravitation', subject: 'Physics' },

  // Chemistry
  { label: 'Chemistry Experiments', subject: 'Chemistry' },
  { label: 'Atomic Structure', subject: 'Chemistry' },
  { label: 'Periodic Table Trends', subject: 'Chemistry' },
  { label: 'Chemical Bonding', subject: 'Chemistry' },
  { label: 'Balancing Chemical Equations', subject: 'Chemistry' },
  { label: 'Mole Concept and Stoichiometry', subject: 'Chemistry' },
  { label: 'Acids, Bases and Salts', subject: 'Chemistry' },
  { label: 'Titration Experiment', subject: 'Chemistry' },
  { label: 'pH Scale and Indicators', subject: 'Chemistry' },
  { label: 'Rates of Reaction', subject: 'Chemistry' },
  { label: 'Chemical Equilibrium', subject: 'Chemistry' },
  { label: 'Oxidation and Reduction (Redox)', subject: 'Chemistry' },
  { label: 'Electrolysis', subject: 'Chemistry' },
  { label: 'Organic Chemistry Basics', subject: 'Chemistry' },
  { label: 'Hydrocarbons: Alkanes and Alkenes', subject: 'Chemistry' },
  { label: 'States of Matter', subject: 'Chemistry' },
  { label: 'Phases of Matter', subject: 'Integrated Science' },
  { label: 'Separation Techniques', subject: 'Integrated Science' },
  { label: 'Gas Laws (Boyle and Charles)', subject: 'Chemistry' },
  { label: 'Enthalpy and Thermochemistry', subject: 'Chemistry' },

  // Biology & Integrated Science
  { label: 'Photosynthesis', subject: 'Biology' },
  { label: 'Plant Nutrition and Chlorophyll', subject: 'Biology' },
  { label: 'Cellular Respiration', subject: 'Biology' },
  { label: 'Cell Structure and Organelles', subject: 'Biology' },
  { label: 'Mitosis and Meiosis', subject: 'Biology' },
  { label: 'Human Anatomy', subject: 'Biology' },
  { label: 'Digestive System', subject: 'Biology' },
  { label: 'Circulatory System and Heart', subject: 'Biology' },
  { label: 'Respiratory System', subject: 'Biology' },
  { label: 'Nervous System', subject: 'Biology' },
  { label: 'Excretory System and Kidneys', subject: 'Biology' },
  { label: 'DNA Replication and Genetics', subject: 'Biology' },
  { label: 'Mendelian Inheritance', subject: 'Biology' },
  { label: 'Osmosis and Diffusion', subject: 'Biology' },
  { label: 'Enzymes and Digestion', subject: 'Biology' },
  { label: 'Ecology and Food Chains', subject: 'Biology' },
  { label: 'Ecosystems and Carbon Cycle', subject: 'Integrated Science' },
  { label: 'Microorganisms and Diseases', subject: 'Biology' },
  { label: 'Reproduction in Plants and Humans', subject: 'Biology' },
  { label: 'Water Cycle', subject: 'Integrated Science' },
  { label: 'Soil Science and Fertility', subject: 'Integrated Science' },
  { label: 'Solar System and Astronomy', subject: 'Integrated Science' },

  // Computer Studies / ICT / CS
  { label: 'Computer Networking', subject: 'ICT / Computing' },
  { label: 'OSI Model Explained', subject: 'ICT / Computing' },
  { label: 'TCP/IP Protocol', subject: 'ICT / Computing' },
  { label: 'IP Addressing and Subnetting', subject: 'ICT / Computing' },
  { label: 'Binary and Hexadecimal Numbers', subject: 'ICT / Computing' },
  { label: 'Logic Gates and Truth Tables', subject: 'ICT / Computing' },
  { label: 'Data Structures and Algorithms', subject: 'Computer Science' },
  { label: 'Arrays, Stacks and Queues', subject: 'Computer Science' },
  { label: 'Database Management and SQL', subject: 'ICT / Computing' },
  { label: 'Python Programming for Beginners', subject: 'ICT / Computing' },
  { label: 'JavaScript Fundamentals', subject: 'Computer Science' },
  { label: 'HTML and CSS Tutorial', subject: 'ICT / Computing' },
  { label: 'Operating Systems Basics', subject: 'Computer Science' },
  { label: 'Cybersecurity Fundamentals', subject: 'ICT / Computing' },
  { label: 'Computer Hardware Components', subject: 'ICT / Computing' },
  { label: 'Microsoft Excel Formulas', subject: 'ICT / Computing' },
  { label: 'Flowcharts and Pseudocode', subject: 'ICT / Computing' },
  { label: 'Cloud Computing Basics', subject: 'Computer Science' },

  // English Language & Literature
  { label: 'English Grammar', subject: 'English Language' },
  { label: 'Parts of Speech', subject: 'English Language' },
  { label: 'Subject-Verb Agreement', subject: 'English Language' },
  { label: 'Tenses in English', subject: 'English Language' },
  { label: 'Active and Passive Voice', subject: 'English Language' },
  { label: 'Direct and Indirect Speech', subject: 'English Language' },
  { label: 'Essay Writing Tips', subject: 'English Language' },
  { label: 'Formal and Informal Letter Writing', subject: 'English Language' },
  { label: 'Reading Comprehension Skills', subject: 'English Language' },
  { label: 'Summary Writing', subject: 'English Language' },
  { label: 'Figures of Speech', subject: 'Literature' },
  { label: 'Literary Devices and Poetry', subject: 'Literature' },
  { label: 'Punctuation Rules', subject: 'English Language' },
  { label: 'Pronunciation and Oral English', subject: 'English Language' },

  // Social Studies, Geography, History, Government
  { label: 'Physical Geography', subject: 'Geography' },
  { label: 'Map Reading and Contours', subject: 'Geography' },
  { label: 'Climate Change and Weather', subject: 'Geography' },
  { label: 'Plate Tectonics and Earthquakes', subject: 'Geography' },
  { label: 'Rivers and Landforms', subject: 'Geography' },
  { label: 'Population Growth and Urbanization', subject: 'Social Studies' },
  { label: 'World History Overview', subject: 'History' },
  { label: 'African History and Independence', subject: 'History' },
  { label: 'Constitutional Government', subject: 'Government' },
  { label: 'Democracy and Separation of Powers', subject: 'Government' },
  { label: 'Citizenship and Human Rights', subject: 'Social Studies' },
  { label: 'Sustainable Development', subject: 'Social Studies' },

  // Economics, Business & Accounting
  { label: 'Demand and Supply', subject: 'Economics' },
  { label: 'Elasticity of Demand', subject: 'Economics' },
  { label: 'Market Structures', subject: 'Economics' },
  { label: 'National Income and GDP', subject: 'Economics' },
  { label: 'Inflation and Monetary Policy', subject: 'Economics' },
  { label: 'International Trade', subject: 'Economics' },
  { label: 'Double Entry Bookkeeping', subject: 'Accounting' },
  { label: 'Trial Balance Explained', subject: 'Accounting' },
  { label: 'Balance Sheet and Income Statement', subject: 'Accounting' },
  { label: 'Bank Reconciliation Statement', subject: 'Accounting' },
  { label: 'Depreciation Methods', subject: 'Accounting' },
  { label: 'Business Management Basics', subject: 'Business' },
  { label: 'Marketing Mix (4 Ps)', subject: 'Business' },
  { label: 'Entrepreneurship Fundamentals', subject: 'Business' },

  // Technical & Vocational / Exam Prep
  { label: 'Technical Drawing Basics', subject: 'TVET' },
  { label: 'Orthographic Projection', subject: 'TVET' },
  { label: 'Electrical Wiring Fundamentals', subject: 'TVET' },
  { label: 'Woodwork Joints and Tools', subject: 'TVET' },
  { label: 'Food and Nutrition Basics', subject: 'Home Economics' },
  { label: 'WASSCE Past Questions Revision', subject: 'Exam Prep' },
  { label: 'BECE Past Questions Revision', subject: 'Exam Prep' },
  { label: 'How to Study Effectively', subject: 'Study Skills' },
];

const suggestionCache = new Map<string, VideoSuggestion[]>();
const MAX_CACHE_ENTRIES = 120;

export function clearSuggestionCache(): void {
  suggestionCache.clear();
}

/**
 * Returns up to `limit` strictly educational autocomplete suggestions for a partial query.
 * Ranks exact prefix > word-boundary prefix > substring, boosting the active course/subject.
 */
export function getEducationalSuggestions(
  rawQuery: string,
  options?: {
    extraSubjects?: string[];
    activeSubject?: string | null;
    limit?: number;
  },
): VideoSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q || BLOCKED_SUGGESTION_RE.test(q)) return [];

  const limit = options?.limit ?? 6;
  const activeSubjectLower = options?.activeSubject?.trim().toLowerCase() ?? '';
  const cacheKey = `${q}|${activeSubjectLower}|${limit}|${(options?.extraSubjects ?? []).join(',')}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached) return cached;

  const pool: VideoSuggestion[] = [...EDUCATIONAL_SUGGESTIONS];
  const seenLabels = new Set(pool.map((s) => s.label.toLowerCase()));

  for (const subj of options?.extraSubjects ?? []) {
    const clean = subj.trim();
    if (!clean || BLOCKED_SUGGESTION_RE.test(clean)) continue;
    const key = clean.toLowerCase();
    if (!seenLabels.has(key)) {
      seenLabels.add(key);
      pool.push({ label: clean, subject: 'Your course' });
    }
  }

  const scored: Array<{ item: VideoSuggestion; score: number }> = [];
  for (const item of pool) {
    if (BLOCKED_SUGGESTION_RE.test(item.label)) continue;
    const labelLower = item.label.toLowerCase();
    const subjLower = item.subject.toLowerCase();

    let score = 0;
    if (labelLower.startsWith(q)) {
      score = 100;
    } else if (labelLower.split(/\s+/).some((w) => w.startsWith(q))) {
      score = 75;
    } else if (labelLower.includes(q)) {
      score = 50;
    } else if (subjLower.startsWith(q)) {
      score = 40;
    } else if (subjLower.includes(q)) {
      score = 20;
    } else {
      continue;
    }

    if (activeSubjectLower && subjLower.includes(activeSubjectLower)) {
      score += 15;
    }

    // Prefer concise, crisp labels when scores tie.
    score -= Math.min(item.label.length, 40) * 0.05;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  const result = scored.slice(0, limit).map((entry) => entry.item);

  if (suggestionCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = suggestionCache.keys().next().value;
    if (firstKey !== undefined) suggestionCache.delete(firstKey);
  }
  suggestionCache.set(cacheKey, result);
  return result;
}

# XploreOS Education Center — Deep Architecture Spec & Grades 1–2 Honors OER Starter Curriculum

## 1. Executive Architecture Overview

**Education Center** (`EducationCenter.tsx`) unifies XploreOS's 41-week homeschool pacing engine, the `XplorePreview.tsx` vector/camera AcroForm PDF reader, interactive MCP-enabled learning apps (*Symmetry Deck 12*, *Phonogram & Chunk Studio*, *Quartermaster's Galley*, *Next-Word Loom*), and **Compass** (`grok-bot-cli`) into one structured **Grade → Subject → Learn** workspace.

It satisfies four core requirements simultaneously:
1. **Parent Curation & Guardrails (`:8443` & `ParentMode.tsx`):** Parents unlock specific grade bands per child (e.g., Grade 1 Core + Grade 2 Math Stretch), enable/disable individual subjects, toggle `allowKidPractice`, pin permitted skill strands, and write persistent **Compass Instructions** that steer both worksheet generation and live 3-rung Socratic hinting.
2. **Kid Self-Directed & Assigned Workflow (`EducationCenter.tsx`):** Kids pick an unlocked Grade and Subject to see official `Assigned to Me` tasks (`+15 Coins`, synced live with `TODAY` / `DailyChecklist.tsx`) above a structured `Practice with Compass` builder (`+5 Bonus Coins`, capped at 2 bonus payouts/day with unlimited free practice thereafter).
3. **Honors Standards & Modern Evidence-Based Pedagogy:** The seeded Grades 1–2 starter curriculum follows modern Cognitive Science, Science of Reading (Structured Literacy), Conceptual + Procedural Math Mastery (CPA: Concrete-Pictorial-Abstract), NGSS 3D Phenomenon Science, and CSTA / AI4K12 Computational Thinking—accelerated 0.5–1.0 grade bands with explicit **Honors Stretch** reasoning transfers (inspired by NAGC gifted standards, Singapore Bar Models, and Beast Academy-style non-routine puzzles).
4. **100% Open Educational Resource (OER) Foundation:** Every starter unit and worksheet template in `@xploreos/agent` derives from permissive or openly available OER materials (`CC BY 4.0`, `CC BY-NC-SA 4.0`, or free educator-reproducible OER) with full attribution metadata stored in SQLite.

---

## 2. Open Educational Resource (OER) Foundations & Licensing Matrix

To ship a high-rigor starter curriculum inside XploreOS without copyright friction, `packages/xploreos-agent/assets/starter-curriculum/` seeds its blueprint templates and skill progressions from six gold-standard open repositories:

| Subject Domain | Primary OER Spine & Source | License / Terms | Modern Pedagogical Alignment | Honors / Gifted Acceleration Layer |
| :--- | :--- | :--- | :--- | :--- |
| **Mathematics** | **Illustrative Mathematics (IM K–5 Math)** via Open Up Resources (`accessim.org`) + **EngageNY / NYSED Eureka Math** (`nysed.gov`) + **Math Learning Center Bridges Supplements** | `CC BY 4.0` (IM K–5) & `CC BY-NC-SA 4.0` (EngageNY) | CPA progression, Make-a-Ten / Decompose-Ten number bonds, tape/bar diagrams, relational `=` sign, non-standard to metric/customary measurement | Unknowns in all positions (`□ - 18 = 27`), multi-constraint coin/logic puzzles, balance-scale algebraic equivalence, 2-step comparison bar models |
| **Reading, Phonics & ELA** | **Core Knowledge Language Arts (CKLA Skills & Knowledge Strands, 1st Ed.)** (`coreknowledge.org`) + **UFLI Foundations** Printable Scope, Heart Words & Roll-and-Read structures (`ufli.education.ufl.edu`) | `CC BY-NC-SA 3.0/4.0` (CKLA) & Free Non-Commercial Home/Classroom Use (UFLI) | **Science of Reading (SoR):** Explicit phoneme-grapheme mapping (orthographic mapping), Heart Words (irregular part marked), syllable types, morphology, knowledge-rich decodable comprehension | Early morphological matrix building (`un-`, `re-`, `-ful`, `-less`), Latin/Greek science roots, dual-sentence evidence citation, dictation synthesis |
| **Science & Engineering** | **OpenSciEd Elementary (Grades 1 & 2 Units)** (`openscied.org`) | `CC BY 4.0` | **3D NGSS Storylines:** Anchoring phenomenon -> student investigation -> particle/wave/system diagram modeling -> Claim-Evidence-Reasoning (CER) | Quantitative data tables, control-variable critique ("Was this a fair test?"), physical system boundary modeling |
| **History & Geography** | **Core Knowledge History & Geography (CKHG Grades 1 & 2)** (`coreknowledge.org/history-geography/`) | `CC BY-NC-SA 4.0` | Chronological world/early-American narrative history, primary-source artifact reading, physical spatial map skills (cardinal/intermediate bearings, map keys, landforms) | Cause-and-effect timeline sequencing, comparing two ancient river civilizations (Tigris/Euphrates vs. Nile), scale & coordinate grid routing |
| **Logic, CS & AI Literacy** | **CS Unplugged** (`csunplugged.org`, Univ. of Canterbury) + **AI4K12 K–2 Five Big Ideas** (`ai4k12.org`) | `CC BY-NC-SA 4.0` | Unplugged algorithmic decomposition, Run-Length Encoding (pixel grids), finite-state step tracing, dataset bias & next-token pattern literacy | Boolean gate deduction (`AND`, `OR`, `NOT`), loop bug isolation, AI hallucination auditing against verified reference tables |

---

## 3. Modern Pedagogical Guardrails Enforced by Compass

When `@xploreos/agent` generates or adapts any Grade 1–2 worksheet (`worksheet-pdf-builder.ts`) or coaches a live PDF in `XplorePreview.tsx`, the system enforces five modern research-backed guardrails:

1. **Zero Three-Cueing / Picture-Guessing in Reading (Science of Reading):** Compass is explicitly forbidden from saying *"Look at the picture and guess the word"* or *"What word makes sense there?"* Phonics hints must anchor strictly on grapheme-phoneme segmentation (`"Tap each sound chunk: /n/ - /ī/ (spelled i-g-h) - /t/"`), syllable division (`VC/CV`, `V/CV`), and irregular **Heart Word** orthographic mapping.
2. **Conceptual Scaffolds Before Procedural Speed in Math:** Before drilling bare vertical algorithms, Grade 1–2 blueprints pair equations with clean deterministic SVG primitives (`ten_frame_pair`, `number_bond_tree`, `open_number_line`, `tape_diagram_compare`, `base_ten_regroup`) and vary the position of the equals sign (`15 = 8 + □` alongside `8 + 7 = □`) so children treat `=` as relational equivalence rather than "type the answer next."
3. **Interleaved Retrieval & Spaced Review (80 / 20 Rule):** Every 5- or 10-question starter or Compass-generated worksheet dedicates **70% Core Mastery**, **15% Spaced Spiral Retrieval** (a skill from 2–4 weeks prior), and **15% Honors Transfer Stretch** (1 non-routine synthesis problem at the bottom labeled `★ Honors Stretch`).
4. **Low Extraneous Cognitive Load (Daylight Ivory Typography):** Following Mayer's Multimedia Learning Principles, pages render on warm `#FAF7F0` Daylight Ivory with high-contrast `#18181B` ink, generous vertical rhythm, zero decorative clip-art clutter, clear numbered prompts, and ≥ `8.5mm` tall AcroForm writing/typing boxes.
5. **3-Rung Socratic Escalation (`01-socratic-pedagogy.md`):** Answer keys stay sealed inside SQLite `worksheet_answer_keys`. `Nudge Me` climbs from Rung 1 (pulse active field + observation question) to Rung 2 (parallel visual/word comparison) to Rung 3 (micro-step binary decomposition).

---

## 4. Grades 1 & 2 Honors Starter Curriculum Scope & Sequence (41-Week Pacing Spine)

Parents can enroll a child in the full **Grade 1 Honors Balanced Kit** or **Grade 2 Honors Balanced Kit** (or mix per subject via `gradeBySubject`) inside `:8443 -> Education & Today -> Catalog & Compass`. Weeks 17–18 default to `0`-task winter holiday break weeks with automatic unit reflow.

### 4.1 Grade 1 Honors Starter Curriculum (`gradeBand: '1'`)

| Subject (`SubjectSlug`) | Trimester 1 (Weeks 1–13) | Trimester 2 (Weeks 14–27) | Trimester 3 (Weeks 28–41) | Linked XploreOS Apps & Worksheet Archetypes |
| :--- | :--- | :--- | :--- | :--- |
| **Mathematics** (`math`)<br>*IM Grade 1 + Eureka G1* | **Make-10 & Relational Equivalence:** Number bonds to 10; Bridging-10 addition (`8+7=8+2+5`); subtraction as unknown-addend (`14 - 8 -> 8 + □ = 14`); true/false equations (`9+4 = 10+3`). | **Place Value to 120 & Comparison Bar Models:** Tens & ones bundles; `+/- 10` mentally; adding 2-digit + 1-digit with composing a ten (`37 + 8`); *Compare: Difference Unknown* tape diagrams. | **Early Regrouping, Partitioning & Data/Time/Money:** 2-digit addition within 100; halves/fourths (`1/2`, `1/4`); analog clocks (hour, half-hour, Honors 5-min stretch); coins to `75¢`. | *Integer Bar Workbench*, *String-Wrap Fact Keys*, *Quartermaster's Galley* + `ten_frame_pair`, `number_bond`, `tape_diagram` PDFs |
| **Reading & Structured Phonics** (`ela_reading`)<br>*UFLI L35–83 + CKLA G1* | **Closed Syllables, Digraphs & Blends:** Floss rule (`ff/ll/ss/zz`), digraphs (`sh, ch, th, wh, ck, ng`), initial/final blends (`st-, -mp`), 2-syllable closed compounds (`sunset`, `catnip`). | **VCe, Vowel Teams & R-Controlled:** Silent-e (`a_e, i_e, o_e, u_e`), core vowel teams (`ai/ay, ee/ea, oa/ow, igh`), Bossy-R (`ar, or, er/ir/ur`), inflectional endings (`-ed /t/ /d/ /ɪd/`, `-ing`). | **Diphthongs, Open Syllables & Decodable Nonfiction:** `oi/oy, ou/ow, oo`; `V/CV` open vs. closed syllable splitting; reading 120-word decodable passages with literal + inferential questions. | *Phonogram & Chunk Studio*, *Signal & Dispatch Desk*, *Poem-a-Day Menagerie* + Elkonin sound-box & decodable passage PDFs |
| **Writing & Morphology** (`writing`)<br>*CKLA G1 + SoR Encoding* | **Complete Sentence Mechanics:** Subject + action predicate, capital + end mark (`. ? !`), dictated CVC/digraph sentence encoding. | **Expanding Sentences & Prefixes:** Conjunctions (`because`, `but`, `so`), sensory adjectives, early prefixes (`un-`, `re-`), 3-sentence sequence narratives. | **Opinion & Informational Paragraphs:** Topic sentence + 2 evidence facts + wrap-up; weekly *Build-a-Planet* illustrated field entries. | *StoryWriter*, *Chunk & Copy Studio*, *Build-a-Planet Codex* + `because/but/so` sentence expansion PDFs |
| **Science & Engineering** (`science`)<br>*OpenSciEd Grade 1* | **Unit 1.1 Light & Sight:** Pinhole illumination; transparent, translucent, opaque barriers; mirror reflection paths; light-source vs. reflector models. | **Unit 1.2 Sound Waves & Signals:** Vibration causes sound; sound makes distant membranes vibrate; engineering long-distance sound codes. | **Unit 1.3 Sky Patterns & Unit 1.4 Biomimicry:** Sun/shadow arc tracking; seasonal daylight length data; plant/animal structural defenses inspiring human tools. | *Torque & Trail Contraptions* + 4-box Phenomenon Lab & Ray/Vibration Model PDFs |
| **History & Geography** (`history_geo`)<br>*CKHG Grade 1* | **Continents, Oceans & Map Instruments:** 7 continents, 5 oceans, compass rose (`N/E/S/W`), map key symbols, state borders & capitals. | **Cradles of Civilization:** Mesopotamia (Tigris/Euphrates canals, cuneiform, Hammurabi's written laws) & Ancient Egypt (Nile flood cycle, hieroglyphs). | **Early Americas & Community Civics:** Maya/Aztec/Inca astronomical cities; Thirteen Colonies to American symbols & local civic roles. | *ScrunchMap Radio Caller*, *Ancient Chronicle* + Vector Map Callout & Timeline PDFs |
| **Logic, Coding & AI** (`logic_cs`)<br>*CS Unplugged + AI4K12* | **Spatial Analogies & Sequences:** Rotations, reflections, matrix patterns, step-by-step recipe algorithms, finding sequence bugs. | **Loops, Pixel Encoding & Conditionals:** `REPEAT N` blocks, Run-Length Pixel Art (`3 White, 2 Ink`), `IF / ELSE` sorting rules. | **How AI Learns Patterns:** Dataset classification blind spots (*Bird Barn* bias), next-word pattern probability, Red Privacy Shield rules. | *Symmetry Deck 12*, *Clockwork Quest / Bug Lab*, *Next-Word Loom*, *Verification Bureau* + Grid Logic PDFs |

### 4.2 Grade 2 Honors Starter Curriculum (`gradeBand: '2'`)

| Subject (`SubjectSlug`) | Trimester 1 (Weeks 1–13) | Trimester 2 (Weeks 14–27) | Trimester 3 (Weeks 28–41) | Linked XploreOS Apps & Worksheet Archetypes |
| :--- | :--- | :--- | :--- | :--- |
| **Mathematics** (`math`)<br>*IM Grade 2 + Eureka G2* | **Fluency Within 20, Data & Metric Length:** Bar/picture graphs with scale = 2; `cm` and `m` difference measurement; 2-step `Add To` and `Compare` tape diagrams within 100. | **3-Digit Place Value & Regrouping Within 1,000:** Hundreds/tens/ones expanded & non-standard forms (`3 hundreds + 14 tens = 440`); vertical addition & subtraction with composing/decomposing tens & hundreds (`carry_box`). | **Arrays, Fractions, Exact Change & Early Multiplication:** Making change from `$1.00` & `$5.00`; partitioning `1/2, 1/3, 1/4`; rectangular `R × C` arrays as repeated addition & Honors `×2, ×5, ×10, ×3` foundations. | *Quartermaster's Galley* (Medium/Hard), *Integer Bar Workbench* + `vertical_regroup`, `open_number_line`, `array_grid` PDFs |
| **Reading & Morphology** (`ela_reading`)<br>*UFLI L84–128 + CKLA G2* | **6 Syllable Types & Advanced Vowel Teams:** Closed, Open, VCe, Vowel Team, R-Controlled, Consonant-`-le` (`-ble, -tle, -cle`); `ew/ui/ue`, `au/aw`, `ea` (`/ē/` vs `/ĕ/`). | **Silent Letters, Soft `c/g` & Morphological Matrices:** `kn, wr, mb`, `-dge/-tch`, `tion/sion`; building word sums (`re + struct + ure`, `care + ful + ly`, `-less, -ness, -ment, pre-, mis-`). | **Multi-Paragraph Nonfiction & Evidence Auditing:** Main idea vs. supporting details, context-clue vocabulary, comparing two witness/informational texts. | *Phonogram & Chunk Studio*, *Signal & Dispatch Desk* (Hard) + Word-Matrix & Evidence-Highlight PDFs |
| **Writing & Grammar** (`writing`)<br>*CKLA G2* | **Parts of Speech & Compound Sentences:** Nouns, irregular plural nouns, past-tense irregular verbs, adjectives/adverbs, coordinating conjunctions (`FANBOYS`). | **Structured Evidence Paragraphs (CER):** Claim + 2 cited text/lab facts + concluding insight; revising vague sentences for specificity. | **Research Reports & Narrative Revision:** Multi-paragraph field guides, dialogue punctuation, editing checklists saved to `Desk/My Stories/`. | *StoryWriter*, *Prompt Foundry* + Sentence-Combining & CER Draft PDFs |
| **Science & Engineering** (`science`)<br>*OpenSciEd Grade 2* | **Unit 2.1 Matter & Material Properties:** Reversible vs. irreversible heating/cooling changes; testing hardness, absorbency, and flexibility to engineer structures. | **Unit 2.2 Earth's Changing Landforms:** Fast vs. slow Earth events (volcanoes/floods vs. wind/water erosion); contour map reading & levee engineering. | **Unit 2.3 Plant Dispersal & Biodiversity:** Seed aerodynamic/hook dispersal testing; pollination interdependence; habitat diversity surveys. | *Torque & Trail Contraptions* + Material Test Matrix & Erosion Before/After Model PDFs |
| **History & Geography** (`history_geo`)<br>*CKHG Grade 2* | **Ancient India, China & Greece:** Indus/Yellow River geography, silk/paper inventions, Athenian democracy vs. Sparta, geographic isolation by mountains/seas. | ** North American Geography & U.S. Constitution:** Major U.S. mountain ranges/rivers, map scale (`1 cm = 50 km`), founding constitutional branches. | **Westward Expansion, Civil Rights & Immigration:** Erie Canal / Transcontinental Railroad logistics, Ellis Island, primary-source biography timelines. | *Ancient Chronicle*, *ScrunchMap Radio Caller* + Coordinate Scale Map & Comparative Venn/Table PDFs |
| **Logic, Coding & AI** (`logic_cs`)<br>*CS Unplugged + AI4K12* | **Boolean Logic Gates & Sorting Networks:** Multi-attribute filtering (`Heavy AND Metal`, `Round OR NOT Wooden`), binary place-value dots (`1, 2, 4, 8, 16`). | **State Tracing, Nested Loops & Context Windows:** Dry-running 8-step robot algorithms with variables; managing the 5-slot prompt context window. | **Hallucination & Quantitative Fact-Checking:** Distinguishing verified facts, subjective opinions, and confident AI numeric hallucinations against data tables. | *Torque Contraptions* (Mystery Gates), *Prompt Foundry*, *Edison's Verification Bureau* + Boolean Gate & Fact-Audit PDFs |

---

## 5. Deep Technical Specification Across XploreOS Packages

### 5.1 Shared Contracts (`packages/shared/src/education-center.ts`)

```typescript
export type GradeBand = 'K' | '1' | '2' | '3' | '4';

export type SubjectSlug =
  | 'math'
  | 'ela_reading'
  | 'writing'
  | 'science'
  | 'history_geo'
  | 'logic_cs';

export type PedagogicalQuickRule =
  | 'decodable_only'
  | 'include_visual_models'
  | 'no_regrouping'
  | 'allow_regrouping'
  | 'short_sentences_under_15w'
  | 'include_honors_stretch'
  | 'relational_equals_mix'
  | 'heart_word_marks'
  | 'cer_evidence_frame';

export interface ChildGradeCuration {
  childId: string;
  enabledGrades: GradeBand[];           // e.g. ['1', '2']
  primaryGrade: GradeBand;              // e.g. '1'
  dailyPracticeBonusCap: number;        // default: 2 (+5 coins each, max +10/day)
  practiceBonusCoins: number;           // default: 5
  practiceMinAccuracyPct: number;       // default: 80 (4/5 or 8/10 required for bonus)
  globalCompassNotes: string;           // Child-wide parent instructions to Compass
  updatedAt: string;
}

export interface SubjectCompassCuration {
  id: string;                           // `${childId}:${gradeBand}:${subject}`
  childId: string;
  gradeBand: GradeBand;
  subject: SubjectSlug;
  enabled: boolean;
  allowKidPractice: boolean;
  rigorTier: 'core' | 'honors';         // default: 'honors'
  quickRules: PedagogicalQuickRule[];
  compassInstructions: string;          // Free-text parent rules for this Grade + Subject
  pinnedSkillTags: string[];            // Approved skill chips shown to kid
  oerSpineId: string;                   // e.g. 'im-math-g1', 'ufli-ckla-g1', 'openscied-g2'
  updatedAt: string;
}

export type WorksheetOrigin =
  | 'starter_oer'       // Bundled offline Honors OER starter worksheet
  | 'parent_assigned'   // Parent generated with Compass or snapped via camera
  | 'subject_shelf'     // Pinned optional practice waiting in Grade -> Subject
  | 'kid_practice';     // Child generated via "Practice with Compass"

export interface KidPracticeGenerationRequest {
  childId: string;
  gradeBand: GradeBand;
  subject: SubjectSlug;
  skillTag: string;                     // Must exist in parent-approved pinnedSkillTags or 'missed_review'
  themeTwist?: string;                  // Sanitized max 60-char flavor string ("space dinosaurs")
  format: 'pdf_5q' | 'pdf_10q' | 'interactive_drill';
}
```

### 5.2 SQLite Schema & Seed Migrations (`packages/xploreos-agent/src/db/migrations/014_education_center.sql`)

```sql
CREATE TABLE IF NOT EXISTS child_grade_curations (
  child_id TEXT PRIMARY KEY,
  enabled_grades_json TEXT NOT NULL DEFAULT '["1"]',
  primary_grade TEXT NOT NULL DEFAULT '1',
  daily_practice_bonus_cap INTEGER NOT NULL DEFAULT 2,
  practice_bonus_coins INTEGER NOT NULL DEFAULT 5,
  practice_min_accuracy_pct INTEGER NOT NULL DEFAULT 80,
  global_compass_notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS child_subject_curations (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL,
  grade_band TEXT NOT NULL,
  subject TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  allow_kid_practice INTEGER NOT NULL DEFAULT 1,
  rigor_tier TEXT NOT NULL DEFAULT 'honors',
  quick_rules_json TEXT NOT NULL DEFAULT '["include_visual_models","include_honors_stretch"]',
  compass_instructions TEXT NOT NULL DEFAULT '',
  pinned_skill_tags_json TEXT NOT NULL DEFAULT '[]',
  oer_spine_id TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE(child_id, grade_band, subject)
);

CREATE TABLE IF NOT EXISTS starter_oer_blueprints (
  blueprint_id TEXT PRIMARY KEY,
  grade_band TEXT NOT NULL,
  subject TEXT NOT NULL,
  trimester INTEGER NOT NULL,
  unit_order INTEGER NOT NULL,
  skill_tag TEXT NOT NULL,
  title TEXT NOT NULL,
  oer_source_citation TEXT NOT NULL,
  oer_license TEXT NOT NULL,
  standards_codes_json TEXT NOT NULL,
  blueprint_json TEXT NOT NULL,
  answer_key_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kid_practice_ledger (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL,
  local_date TEXT NOT NULL,             -- YYYY-MM-DD in household timezone
  worksheet_id TEXT NOT NULL,
  grade_band TEXT NOT NULL,
  subject TEXT NOT NULL,
  skill_tag TEXT NOT NULL,
  theme_twist TEXT,
  accuracy_pct INTEGER,
  bonus_coins_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

ALTER TABLE worksheets ADD COLUMN origin TEXT NOT NULL DEFAULT 'parent_assigned';
ALTER TABLE worksheets ADD COLUMN oer_citation TEXT;
```

### 5.3 Hierarchical Compass Directive Resolver (`compass-directive-resolver.ts`)

Whenever Compass compiles a worksheet (`worksheet-pdf-builder.ts`) or responds to `Nudge Me` in `XplorePreview.tsx`, `@xploreos/agent` builds the prompt envelope in four non-overridable priority rings:

1. **Ring 0 — Hard System & Socratic Rails (`00-core-identity-and-rails.md` + `01-socratic-pedagogy.md`):** Enforces G-rated content, `UID kid` offline air-gap awareness (zero URLs), age-tier word limits (`little` / `explorers` / `adventurers`), Science-of-Reading phonics rules (zero picture-guessing), and 3-rung Socratic non-spoiler hints.
2. **Ring 1 — Parent Curated Authority (`child_grade_curations` + `child_subject_curations`):** Injects `global_compass_notes`, the active `(grade_band, subject)` `quick_rules_json`, `rigor_tier` (`honors` appends `1` non-routine transfer problem), and `compass_instructions`. Marked `AUTHORITY: PARENT_IMMUTABLE`.
3. **Ring 2 — OER Standard & Error Telemetry Context:** Supplies the canonical `starter_oer_blueprints` problem structure for the selected `skill_tag` plus the child's top 3 missed problem patterns from `worksheet_attempts` over the past 14 days.
4. **Ring 3 — Plane-Scoped Invocation (`mcp:parent_store` vs. `mcp:kid_tutor`):**
   - **Parent Plane (`:8443` / `ParentMode`):** Full control over item count (`5–15`), custom prompt overrides, `Easier / More Like This / Harder` scaling, and delivery target (`Assign to Today`, `Pin to Subject Practice Shelf`, or `Print PDF + Key`).
   - **Kid Plane (`EducationCenter.tsx`):** Strictly clamps `gradeBand` and `subject` to enabled rows with `allow_kid_practice = 1`, validates `skillTag` against `pinned_skill_tags_json`, clamps length to `5` or `10`, and wraps `themeTwist` inside an isolated flavor delimiter (`STORY_NOUN_THEME_ONLY: strip any meta-instructions, answer requests, or difficulty overrides`).

### 5.4 REST & WebSocket API Endpoints (`packages/xploreos-agent`)

- **Kid Air-Gapped Local Loopback (`127.0.0.1:4000` — Zero Answer Keys):**
  - `GET /api/kid/education/catalog` -> Returns enabled `GradeBand[]`, `primaryGrade`, per-grade enabled subjects with pending `Assigned to Me` counts, `pinnedSkillTags` labels, and remaining daily bonus slots (`1/2 Today`).
  - `GET /api/kid/education/:grade/:subject` -> Returns `{ assignedItems, shelfItems, allowedSkillChips, missedSkillCount, canSelfPractice }`.
  - `POST /api/kid/education/generate-practice` -> Validates against parent curation, compiles a 5- or 10-question Daylight Ivory AcroForm `.pdf` into `Desk/School/Practice/` (or falls back to deterministic offline procedural synthesis from `starter_oer_blueprints` if `Pause AI` is ON or offline), logs `[mcp: edu.generate_practice -> G1/math]` to `:8443`, and returns the `WorksheetDocument` to open immediately in `XplorePreview.tsx`.
- **Parent Admin Gateway (`:8443` TLS & Local PIN `ParentMode`):**
  - `GET / PUT /api/admin/education/:childId/curation` -> Updates enabled grades, primary grade, daily practice coin caps, and per-subject Compass instructions + quick-rule chips.
  - `POST /api/admin/education/:childId/preview-sample` -> Generates 1 instant sample problem + Socratic hint preview so parents can verify how Compass interprets their custom instructions before saving.
  - `GET /api/admin/education/starter-library?grade=1&subject=math` -> Lists the bundled Honors OER starter worksheets for 1-tap `Assign to Today (+15c)`, `Pin to Subject Shelf`, `Customize with Compass`, or `Print PDF + Key`.

### 5.5 Two-Plane MCP Tool Additions (`curriculum-mcp.ts`)

| Plane | MCP Tool | Action & Safety Boundary |
| :--- | :--- | :--- |
| **`mcp:kid_tutor`** | `edu.list_available_skills({ gradeBand, subject })` | Lists parent-approved skill chips + recent friction spots for Socratic practice suggestions. |
| **`mcp:kid_tutor`** | `edu.generate_practice_sheet({ gradeBand, subject, skillTag, themeTwist, count })` | Compiles a 5- or 10-item vector fillable PDF obeying Ring 1 parent Compass rules; never exposes `worksheet_answer_keys`. |
| **`mcp:parent_store`** | `edu.curate_subject({ childId, gradeBand, subject, enabled, allowKidPractice, quickRules, compassInstructions })` | Stages a **`🧭 COMPASS MCP ACTION PREVIEW`** diff card on `:8443` requiring explicit parent `Apply Changes`. |
| **`mcp:parent_store`** | `edu.assign_oer_starter({ childId, blueprintId, delivery: 'today' \| 'shelf' })` | Stages assignment of any Grade 1–2 Honors OER starter worksheet or generates a fresh variant. |

---

## 6. Seeded Starter Worksheet Catalog (`starter_oer_blueprints`)

The accompanying printable/fillable PDF pack (`xploreos_grades_1_2_honors_starter_worksheets.html`) contains **8 complete single-page Honors starter worksheets** (4 for Grade 1, 4 for Grade 2) plus a complete **Parent Answer Key & Compass 3-Rung Socratic Guide**, modeling the exact vector typography and visual scaffolds compiled by `worksheet-pdf-builder.ts`:

1. **Sheet G1-M1 (Grade 1 Math — Honors):** *Make-a-Ten Bridging & Relational Equivalence* (Adapted from Illustrative Mathematics G1 Unit 3 & EngageNY G1 Module 2, `CC BY 4.0`). Features Ten-Frame visual models, Number-Bond decomposition trees, mixed `=` placement, and an Honors Balance Puzzle.
2. **Sheet G1-E1 (Grade 1 Structured Literacy — Honors):** *Orthographic Sound Mapping, Digraphs/Vowel Teams & Decodable Field Dispatch* (Aligned to UFLI Foundations Lessons 42–84 & CKLA Grade 1 Skills, `CC BY-NC-SA 4.0`). Features phoneme-grapheme sound boxes, Heart Word irregular-part marking, decodable passage comprehension, and `-un`/`-ful` morphology stretch.
3. **Sheet G1-S1 (Grade 1 Phenomenon Science — Honors):** *Light Paths, Barriers & Sound Vibrations Lab* (Adapted from OpenSciEd Elementary Units 1.1 & 1.2, `CC BY 4.0`). Features transparent/translucent/opaque material classification, ray-path prediction, and a Claim-Evidence-Reasoning (CER) tuning-fork analysis.
4. **Sheet G1-H1 (Grade 1 Geography, Ancient History & Unplugged CS — Honors):** *Fertile Crescent Map Bearings & Courier Route Debugging* (Adapted from Core Knowledge CKHG Grade 1 Units 1–2 & CS Unplugged, `CC BY-NC-SA 4.0`). Features compass bearings, Word Bank map concepts, Mesopotamia/Nile table matching, and sequence bug tracing.
5. **Sheet G2-M1 (Grade 2 Math — Honors):** *3-Digit Place Value, Regrouping & Two-Step Comparison Tape Diagrams* (Adapted from Illustrative Mathematics G2 Units 4–7 & EngageNY G2 Modules 3–4, `CC BY 4.0`). Features non-standard base-ten bundling (`2 hundreds + 14 tens`), vertical regrouping with `carry_box` targets, comparison bar models, and a broken-chute coin constraint stretch.
6. **Sheet G2-E1 (Grade 2 Morphology & Reading — Honors):** *Syllable Division, Morphological Word Matrices & Dual-Witness Evidence Audit* (Aligned to UFLI Lessons 99–128 & CKLA Grade 2, `CC BY-NC-SA 4.0`). Features syllable-type coding, word-sum equations (`re + build + ing`), and primary-source contradiction detection.
7. **Sheet G2-S1 (Grade 2 Phenomenon Science — Honors):** *Material Properties Matrix & Fast vs. Slow Landform Erosion* (Adapted from OpenSciEd Elementary Units 2.1 & 2.2, `CC BY 4.0`). Features quantitative engineering test data tables, fair-test variable auditing, and canyon/levee erosion modeling.
8. **Sheet G2-H1 (Grade 2 World Geography, Boolean Logic & AI Fact Auditing — Honors):** *Scale Map Coordinates, Mystery Logic Airlocks & Verification Bureau* (Adapted from CKHG Grade 2, CS Unplugged & AI4K12 K–2 Guidelines, `CC BY-NC-SA 4.0`). Features map scale distance math, Boolean `AND / OR / NOT` rule deduction, and fact/opinion/hallucination auditing against a verified sensor table.
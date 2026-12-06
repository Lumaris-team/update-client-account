// AI Search — D1-backed instance provisioning for the Lumaris workspace.
//
// Creates one AI Search instance per content database. Each instance runs a
// read-only UNION query that turns rows into searchable documents with
// meta_* columns used for filtering (lesson / subject / chapter).
//
// Prerequisites:
//   CF_API_TOKEN      — API token with "AI Search: Edit" (account scope)
//   SERVICE_TOKEN_ID  — token_id of a service API token holding
//                       "AI Search Index Engine" (includes D1 Read).
//                       Create it in the dashboard: My Profile → API Tokens →
//                       Create Custom Token → Account → AI Search Index Engine.
//
// Usage:
//   CF_API_TOKEN=... SERVICE_TOKEN_ID=... node ai-search/setup.mjs [--status]

const ACCOUNT_ID = "b0982cefacb7dc212f610a593a8cee36";
const API = "https://api.cloudflare.com/client/v4";

const D1 = {
  subjects_data: "76bb4641-3e6b-446e-ba44-61471c028dac",
  learning: "81b6860b-f4e2-44e3-94ae-670ab4c96cbe",
  timetable: "e90910eb-6dd0-4e5e-a6d9-88cae3759dde",
  school_data: "6261427c-8962-4c0c-91e0-cb667e8f5f13",
};

// ---------- Queries ----------
// Constraints (AI Search D1 source): single SELECT/WITH, no ";", "--", "/*",
// no bound params, no INSERT/UPDATE/DELETE/REPLACE/PRAGMA keywords anywhere
// (including literals), no ORDER BY/LIMIT, must return a unique `id`.
// meta_* columns (max 5) become filterable metadata.

const Q_SUBJECTS = `WITH docs AS (
  SELECT
    CAST(c.lesson_id AS TEXT) || '-main' AS id,
    c.lesson_name AS title,
    'chapter' AS meta_kind,
    CAST(c.subject_id AS TEXT) AS meta_subject,
    CAST(c.lesson_id AS TEXT) AS meta_lesson,
    substr(
      'Chapitre: ' || coalesce(c.lesson_name,'') || char(10) ||
      'Matière ID: ' || coalesce(CAST(c.subject_id AS TEXT),'') || char(10) ||
      coalesce(c.lesson_description,'') || char(10) || char(10) ||
      '=== COURS ===' || char(10) || coalesce(c.body,'') || char(10) || char(10) ||
      '=== DÉFINITIONS ===' || char(10) || coalesce(c.definitions,'') || char(10) || char(10) ||
      '=== NOTIONS & VOCABULAIRE ===' || char(10) || coalesce(c.key_concepts,'') || char(10) || char(10) ||
      '=== TRADUCTIONS ===' || char(10) || coalesce(c.translations,'') || char(10) || char(10) ||
      '=== ERREURS DE L''ÉLÈVE ===' || char(10) || coalesce(c.error_log,'') || char(10) || char(10) ||
      '=== CARTE MENTALE ===' || char(10) || coalesce(c.mind_card,'') || char(10) || char(10) ||
      '=== SCHÉMA ===' || char(10) || coalesce(c.diagram,'') || char(10) || char(10) ||
      '=== NOTES DU PROF ===' || char(10) || coalesce(c.teacher_notes,'') || char(10) || char(10) ||
      '=== MAÎTRISE ===' || char(10) || coalesce(c.mastery,'') || char(10) ||
      '=== LACUNES ===' || char(10) || coalesce(c.gaps,''),
      1, 55000
    ) AS content
  FROM chapters c
  WHERE coalesce(c.body,'') != '' OR coalesce(c.definitions,'') != '' OR coalesce(c.key_concepts,'') != ''
  UNION ALL
  SELECT
    CAST(c.lesson_id AS TEXT) || '-flash',
    c.lesson_name || ' — flashcards',
    'flashcards',
    CAST(c.subject_id AS TEXT),
    CAST(c.lesson_id AS TEXT),
    substr(coalesce(c.flashcards,''), 1, 40000)
  FROM chapters c
  WHERE c.flashcards IS NOT NULL AND c.flashcards != ''
  UNION ALL
  SELECT
    CAST(c.lesson_id AS TEXT) || '-tests',
    c.lesson_name || ' — activités et tests',
    'tests',
    CAST(c.subject_id AS TEXT),
    CAST(c.lesson_id AS TEXT),
    substr(
      coalesce(c.tests,'') || char(10) || char(10) ||
      '=== RÉSULTATS ===' || char(10) || coalesce(c.tests_results,''),
      1, 40000
    )
  FROM chapters c
  WHERE (c.tests IS NOT NULL AND c.tests != '') OR (c.tests_results IS NOT NULL AND c.tests_results != '')
)
SELECT id, title, content, meta_kind, meta_subject, meta_lesson FROM docs`;

const Q_LEARNING = `SELECT
  s.id || '-session' AS id,
  coalesce(s.chapter_name,'session') || ' — ' || coalesce(s.activity_type,'') || '/' || coalesce(s.method,'') AS title,
  'session' AS meta_kind,
  CAST(s.chapter_id AS TEXT) AS meta_chapter,
  CAST(coalesce(s.subject_id,0) AS TEXT) AS meta_subject,
  s.method AS meta_method,
  substr(
    'Chapitre: ' || coalesce(s.chapter_name,'') || char(10) ||
    'Matière: ' || coalesce(s.subject_name,'') || char(10) ||
    'Type: ' || coalesce(s.activity_type,'') || char(10) ||
    'Méthode: ' || coalesce(s.method,'') || char(10) ||
    'Statut: ' || coalesce(s.status,'') || char(10) ||
    'Score: ' || coalesce(CAST(s.score AS TEXT),'') || char(10) ||
    'Points: ' || coalesce(CAST(s.points AS TEXT),'') || char(10) ||
    'Créée: ' || coalesce(s.created_at,'') || char(10) || char(10) ||
    '=== RÉSUMÉ ===' || char(10) || coalesce(s.summary,'') || char(10) || char(10) ||
    '=== RÉPONSES ===' || char(10) || substr(coalesce(s.answers_json,''),1,25000),
    1, 35000
  ) AS content
FROM learning_sessions s
WHERE s.status != 'discarded'`;

const Q_TIMETABLE = `SELECT
  'task-' || CAST(t.task_id AS TEXT) AS id,
  t.title AS title,
  'task' AS meta_kind,
  coalesce(t.subject_id,'') AS meta_subject,
  coalesce(CAST(t.chapter_id AS TEXT),'') AS meta_chapter,
  substr(
    'Titre: ' || coalesce(t.title,'') || char(10) ||
    'Description: ' || coalesce(t.text_body,'') || char(10) ||
    'Matière ID: ' || coalesce(t.subject_id,'') || char(10) ||
    'Chapitre ID: ' || coalesce(CAST(t.chapter_id AS TEXT),'') || char(10) ||
    'Méthode: ' || coalesce(t.learn_method,'') || char(10) ||
    'Action liée: ' || coalesce(t.linked_action,'') || char(10) ||
    'Période: ' || coalesce(t.periods,'') || char(10) ||
    'Fait: ' || coalesce(CAST(t.is_done AS TEXT),'') || char(10) ||
    coalesce(t.comments,'') || char(10) || coalesce(t.ai_comments,''),
    1, 12000
  ) AS content
FROM tasks t`;

const Q_SCHOOL = `WITH docs AS (
  SELECT
    'mark-' || CAST(m.mark_id AS TEXT) AS id,
    coalesce(m.titre,'Note') || ' — ' || coalesce(m.matiere,'') AS title,
    'mark' AS meta_kind,
    m.matiere AS meta_subject,
    CAST(m.mark_id AS TEXT) AS meta_ref,
    substr(
      'Matière: ' || coalesce(m.matiere,'') || char(10) ||
      'Titre: ' || coalesce(m.titre,'') || char(10) ||
      'Note: ' || coalesce(m.note,'') || '/' || coalesce(m.note_sur,'') || char(10) ||
      'Période: ' || coalesce(m.periode,'') || char(10) ||
      'Date: ' || coalesce(m.date,'') || char(10) ||
      'Coef: ' || coalesce(m.coefficient,'') || char(10) ||
      'Moyenne classe: ' || coalesce(m.classe_moyenne,'') || char(10) ||
      'Min/Max classe: ' || coalesce(m.classe_min,'') || '/' || coalesce(m.classe_max,'') || char(10) ||
      'Commentaire: ' || coalesce(m.commentaire,''),
      1, 8000
    ) AS content
  FROM ed_marks m
  UNION ALL
  SELECT
    'hw-' || CAST(h.homework_id AS TEXT),
    coalesce(h.ed_subject_name,'Devoir') || ' — ' || coalesce(h.body,''),
    'homework',
    h.ed_subject_name,
    CAST(h.homework_id AS TEXT),
    substr(
      'Matière: ' || coalesce(h.ed_subject_name,'') || char(10) ||
      'Devoir: ' || coalesce(h.body,'') || char(10) ||
      'Jour: ' || coalesce(h.day,'') || char(10) ||
      'Rendu: ' || coalesce(h.give_day,'') || char(10) ||
      'Fait: ' || coalesce(CAST(h.done AS TEXT),'') || char(10) ||
      'Interrogation: ' || coalesce(CAST(h.test AS TEXT),''),
      1, 8000
    )
  FROM ed_homeworks h
)
SELECT id, title, content, meta_kind, meta_subject, meta_ref FROM docs`;

const INSTANCES = [
  { id: "lumaris-subjects", source: D1.subjects_data, query: Q_SUBJECTS },
  { id: "lumaris-learning", source: D1.learning, query: Q_LEARNING },
  { id: "lumaris-timetable", source: D1.timetable, query: Q_TIMETABLE },
  // school_data (ed_marks / ed_homeworks) is currently EMPTY — instance
  // creation requires at least one row. Re-add once marks exist:
  // { id: "lumaris-school", source: D1.school_data, query: Q_SCHOOL },
];

// ---------- Runner ----------

const TOKEN = process.env.CF_API_TOKEN;
const SERVICE_TOKEN_ID = process.env.SERVICE_TOKEN_ID;
const STATUS_ONLY = process.argv.includes("--status");

async function api(path, init = {}) {
  const res = await fetch(`${API}/accounts/${ACCOUNT_ID}/ai-search/namespaces/default${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(`${init.method || "GET"} ${path} → ${res.status}: ${JSON.stringify(data.errors || data).slice(0, 400)}`);
  }
  return data.result;
}

const list = await api("/instances");
const existing = new Map((Array.isArray(list) ? list : list?.result || []).map((i) => [i.id, i]));

if (STATUS_ONLY) {
  for (const name of INSTANCES.map((i) => i.id)) {
    const inst = existing.get(name);
    console.log(name, inst ? JSON.stringify({ status: inst.status, docs: inst.num_documents ?? inst.document_count, updated: inst.updated_at }) : "ABSENT");
  }
  process.exit(0);
}

if (!TOKEN) { console.error("CF_API_TOKEN requis"); process.exit(1); }
if (!SERVICE_TOKEN_ID) { console.error("SERVICE_TOKEN_ID requis (token service 'AI Search Index Engine')"); process.exit(1); }

for (const inst of INSTANCES) {
  if (existing.has(inst.id)) {
    console.log(`↷ ${inst.id} existe déjà — ignoré (supprime-le dans le dashboard pour recréer)`);
    continue;
  }
  try {
    const created = await api("/instances", {
      method: "POST",
      body: JSON.stringify({
        id: inst.id,
        type: "d1",
        source: inst.source,
        token_id: SERVICE_TOKEN_ID,
        source_params: { d1: { query: inst.query, template: "content_only" } },
      }),
    });
    console.log(`✓ ${inst.id} créé —`, JSON.stringify(created).slice(0, 200));
  } catch (e) {
    console.error(`✗ ${inst.id}: ${e.message}`);
  }
}

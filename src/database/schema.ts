export default {
  "version": 1,
  "description": "Schéma déclaratif des bases D1 Lumaris. Le synchroniseur ajoute la structure déclarée; un remplacement de table n’est effectué que lorsqu’une entrée demande explicitement drop_existing_for_rename avec renamed_from.",
  "conventions": {
    "columns[].nullable": "true si la colonne accepte NULL",
    "columns[].default": "valeur littérale utilisée quand nullable=false (ou pour tout DEFAULT)",
    "columns[].default_sql": "expression SQL brute pour les DEFAULT calculés (ex: datetime('now'))",
    "columns[].primary_key": "uniquement pris en compte à la création de la table",
    "columns[].renamed_from": "ancien nom — déclenche ALTER TABLE RENAME COLUMN si la colonne manque",
    "tables[].renamed_from": "ancien nom de table — déclenche ALTER TABLE RENAME TO",
    "tables[].default_rows": "liste de lignes (tableaux de valeurs dans l'ordre des colonnes), insérées uniquement si la table est vide",
    "tables[].ensure_rows": "liste de lignes (objets {colonne: valeur}) insérées si leur clé primaire est absente; les lignes existantes ne sont modifiées que pour les colonnes explicitement listées dans ensure_rows_update_columns",
    "tables[].ensure_rows_update_columns": "liste facultative de colonnes non-PK dont les valeurs des ensure_rows sont réconciliées exactement à chaque sync et comparées par verify; permet de maintenir les defaults sans toucher aux choix actifs",
    "type": "vide = colonne sans type déclaré (affinité BLOB), comme dans le schéma d'origine",
    "tables[].indexes": "index déclaratif {name, columns, unique?} — créé si absent et vérifié à chaque synchronisation",
    "tables[].drop_existing_for_rename": "si true avec renamed_from, supprime la table cible existante puis renomme la source; les données de la source sont conservées",
    "tables[].drop_indexes_after_rename": "index anciens à supprimer après le renommage explicite d’une table",
    "workspace_prefs.setting": "clés de préférences JSON par compte; site.navbar.order stocke une liste d’identifiants de pages (workspace et all obligatoires, workspace/all/luma par défaut); tasks.field_visibility stocke les champs de tâches masqués par le frontend dans value (false = masqué), sans supprimer ni modifier les données des tâches; les champs absents restent visibles par défaut"
  },
  "definitions": {
    "email_columns": [
      {
        "name": "received_at",
        "type": "TEXT",
        "nullable": false
      },
      {
        "name": "message_id",
        "type": "TEXT",
        "nullable": false
      },
      {
        "name": "sender",
        "type": "TEXT",
        "nullable": false
      },
      {
        "name": "recipients",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "cc",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "bcc",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "subject",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "text_body",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "html_body",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "headers",
        "type": "TEXT",
        "nullable": false
      },
      {
        "name": "attachements",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "raw",
        "type": "TEXT",
        "nullable": false
      },
      {
        "name": "size",
        "type": "REAL",
        "nullable": false
      },
      {
        "name": "subdomain",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "ai_comments",
        "type": "TEXT",
        "nullable": true
      },
      {
        "name": "additional_data",
        "type": "TEXT",
        "nullable": true
      }
    ]
  },
  "databases": [
    {
      "name": "timetable",
      "id": "e90910eb-6dd0-4e5e-a6d9-88cae3759dde",
      "tables": [
        {
          "name": "methods",
          "columns": [
            {
              "name": "method_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "description",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "default_rows": [
            [
              1,
              "Apprentissage",
              "Course learning / lesson intake"
            ],
            [
              2,
              "Révision",
              "Review sessions and spaced repetition"
            ],
            [
              3,
              "Ajout de leçon",
              "Importing lesson content (PDF, voice, OCR…)"
            ],
            [
              4,
              "Flashcards",
              "Flashcard generation and review"
            ],
            [
              5,
              "Tests & activités",
              "Exercise and test generation"
            ],
            [
              6,
              "Questions IA",
              "Asking the AI about the course"
            ],
            [
              7,
              "Évaluation",
              "Awaiting / taking an evaluation"
            ]
          ]
        },
        {
          "name": "priorities",
          "columns": [
            {
              "name": "priority_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "level",
              "type": "INTEGER",
              "nullable": true
            }
          ],
          "default_rows": [
            [
              1,
              "Low",
              "#6ee7a0",
              1
            ],
            [
              2,
              "Normal",
              "#8cecff",
              2
            ],
            [
              3,
              "High",
              "#fbbf24",
              3
            ],
            [
              4,
              "Urgent",
              "#fb7185",
              4
            ]
          ]
        },
        {
          "name": "attention_levels",
          "columns": [
            {
              "name": "attention_level_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "level",
              "type": "INTEGER",
              "nullable": true
            }
          ],
          "default_rows": [
            [
              1,
              "Low",
              "#6ee7a0",
              1
            ],
            [
              2,
              "Medium",
              "#fbbf24",
              2
            ],
            [
              3,
              "High",
              "#fb7185",
              3
            ]
          ]
        },
        {
          "name": "folders",
          "columns": [
            {
              "name": "folder_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "icon",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "parent_id",
              "type": "INTEGER",
              "nullable": true
            }
          ],
          "default_rows": [
            [
              1,
              "General",
              "/",
              "#8cecff",
              null,
              null
            ]
          ]
        },
        {
          "name": "flags",
          "columns": [
            {
              "name": "flag_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "icon",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "description",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "labels",
          "columns": [
            {
              "name": "label_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "description",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "task_types",
          "columns": [
            {
              "name": "type_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "color",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "description",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "templates",
          "columns": [
            {
              "name": "template_id",
              "type": "INTEGER",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "kind",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "payload",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": true,
              "default_sql": "datetime('now')"
            }
          ]
        },
        {
          "name": "events",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "push_tasks",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "primary_key": [
            "task_id"
          ]
        },
        {
          "name": "repeat_events",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "primary_key": [
            "task_id"
          ]
        },
        {
          "name": "tasks",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "allow_luma_to_do_it",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "subject_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "chapter_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "chapter_part_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "type_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "methods_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attention_level_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_homework",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "homeworks_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "push_tasks",
              "type": "",
              "nullable": true
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "learn_method",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "primary_key": [
            "task_id"
          ]
        },
        {
          "name": "repeat_tasks",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "allow_luma_to_do_it",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "subject_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "chapter_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "chapter_part_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "type_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "methods_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attention_level_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "primary_key": [
            "task_id"
          ]
        },
        {
          "name": "trash_events",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "push_tasks",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "trashed_at",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "trash_tasks",
          "columns": [
            {
              "name": "task_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "is_done",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "allow_luma_to_do_it",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "parenttasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "subtasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "steps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "subject_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "chapter_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "chapter_part_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flags_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "labels_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "type_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "methods_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "priority_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attention_level_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "urls",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "remind",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "remind_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "additional_data",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_homework",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "homeworks_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "push_tasks",
              "type": "",
              "nullable": true
            },
            {
              "name": "linked_action",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "duration",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "scope",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "after_class",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "daypart",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "slot",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "validated",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "frequency",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "excludes_periods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "next_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done_dates",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "trashed_at",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "device_tokens",
          "columns": [
            {
              "name": "token_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "platform",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "push_token",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "app_version",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "device_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "last_seen",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "audience",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "disabled",
              "type": "BOOLEAN",
              "nullable": false
            }
          ]
        }
      ]
    },
    {
      "name": "subjects_data",
      "id": "76bb4641-3e6b-446e-ba44-61471c028dac",
      "tables": [
        {
          "name": "subjects",
          "columns": [
            {
              "name": "subject_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "subject_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ed_subject_id",
              "type": "INT",
              "nullable": true
            },
            {
              "name": "ed_subject_code",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ed_subject_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "methods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "teacher_notes",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_foreign_language",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "foreign_language",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "icon_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "chapters_diagram",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "graphs",
              "type": "TEXT",
              "nullable": false,
              "default": "[]"
            },
            {
              "name": "has_calculator",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "has_converter",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "has_readings",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "exam_templates",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "error_log",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "indexes": [
            {
              "name": "uq_subjects_subject_id",
              "columns": [
                "subject_id"
              ],
              "unique": true
            }
          ]
        },
        {
          "name": "chapters",
          "columns": [
            {
              "name": "lesson_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "lesson_name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "lesson_description",
              "type": "",
              "nullable": true
            },
            {
              "name": "parents_lessons_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "childs_lessons_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "subject_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw_lessons",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw_recorded_lessons",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flashcards",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests_results",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_files",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_quizlets",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_websites",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_method",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "is_yearly",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "methods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "session_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "awaiting_evaluation",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "review_plan",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "teacher_notes",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "mastery",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "gaps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "diagram",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "mind_card",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "error_log",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "definitions",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "key_concepts",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "translations",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "lesson_scope",
              "type": "TEXT",
              "nullable": true,
              "default": "'chapter'"
            },
            {
              "name": "evaluations",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_book",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            }
          ],
          "indexes": [
            {
              "name": "uq_chapters_lesson_id",
              "columns": [
                "lesson_id"
              ],
              "unique": true
            },
            {
              "name": "idx_chapters_subject_lesson",
              "columns": [
                "subject_id",
                "lesson_id"
              ]
            }
          ],
          "primary_key": [
            "lesson_id"
          ]
        },
        {
          "name": "generation_jobs",
          "columns": [
            {
              "name": "job_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "lesson_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "kind",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "status",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "payload",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "updated_at",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "indexes": [
            {
              "name": "uq_generation_jobs_job_id",
              "columns": [
                "job_id"
              ],
              "unique": true
            },
            {
              "name": "idx_generation_jobs_lesson_status",
              "columns": [
                "lesson_id",
                "status",
                "updated_at"
              ]
            }
          ]
        },
        {
          "name": "trash_chapters",
          "columns": [
            {
              "name": "lesson_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "lesson_name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "lesson_description",
              "type": "",
              "nullable": true
            },
            {
              "name": "parents_lessons_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "childs_lessons_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "subject_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "ai_comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "comments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw_lessons",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw_recorded_lessons",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "flashcards",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "tests_results",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_files",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_quizlets",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_websites",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_method",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "is_yearly",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "methods",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "session_date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "awaiting_evaluation",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "review_plan",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "teacher_notes",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "attachements_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "mastery",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "gaps",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "diagram",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "mind_card",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "error_log",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "definitions",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "key_concepts",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "translations",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "lesson_scope",
              "type": "TEXT",
              "nullable": true,
              "default": "'chapter'"
            },
            {
              "name": "evaluations",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_book",
              "type": "INTEGER",
              "nullable": true,
              "default": 0
            },
            {
              "name": "trashed_at",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "indexes": [
            {
              "name": "uq_trash_chapters_lesson_id",
              "columns": [
                "lesson_id"
              ],
              "unique": true
            },
            {
              "name": "idx_trash_chapters_subject_trashed",
              "columns": [
                "subject_id",
                "trashed_at",
                "lesson_id"
              ]
            }
          ]
        }
      ]
    },
    {
      "name": "school_data",
      "id": "6261427c-8962-4c0c-91e0-cb667e8f5f13",
      "tables": [
        {
          "name": "ed_marks",
          "columns": [
            {
              "name": "mark_id",
              "type": "INT",
              "nullable": false
            },
            {
              "name": "periode",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "matiere",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "titre",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "note",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "note_sur",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "coefficient",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "non_significatif",
              "type": "BOOLEAN",
              "nullable": false
            },
            {
              "name": "date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "date_saisie",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "classe_moyenne",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "classe_min",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "classe_max",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "commentaire",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "source",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_new",
              "type": "BOOLEAN",
              "nullable": true
            },
            {
              "name": "signature",
              "type": "TEXT",
              "nullable": true
            }
          ]
        },
        {
          "name": "ed_timetable",
          "columns": [
            {
              "name": "id",
              "type": "INTEGER",
              "nullable": true,
              "primary_key": true
            },
            {
              "name": "payload",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false
            }
          ]
        },
        {
          "name": "ed_homeworks",
          "renamed_from": "homeworks",
          "drop_existing_for_rename": true,
          "drop_indexes_after_rename": [
            "idx_homeworks_deleted",
            "idx_homeworks_date"
          ],
          "columns": [
            {
              "name": "id_devoir",
              "type": "TEXT",
              "nullable": true,
              "primary_key": true
            },
            {
              "name": "date",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "signature",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "subject",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "done",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "is_new",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "deleted",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "first_seen",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "last_seen",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "last_changed",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "content_signature",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "prev_raw",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "task_change_sig",
              "type": "TEXT",
              "nullable": true
            }
          ],
          "indexes": [
            {
              "name": "idx_ed_homeworks_deleted",
              "columns": [
                "deleted"
              ]
            },
            {
              "name": "idx_ed_homeworks_date",
              "columns": [
                "date"
              ]
            }
          ]
        },
        {
          "name": "ed_homework_sync_queue",
          "columns": [
            {
              "name": "id_devoir",
              "type": "TEXT",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "done",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "updated_at",
              "type": "TEXT",
              "nullable": false
            }
          ]
        }
      ]
    },
    {
      "name": "emails",
      "id": "abc9ed10-0376-4c42-a361-266060d50cc2",
      "tables": [
        {
          "name": "accounts",
          "columns_ref": "email_columns"
        },
        {
          "name": "important",
          "columns_ref": "email_columns"
        },
        {
          "name": "other",
          "columns_ref": "email_columns"
        },
        {
          "name": "personal",
          "columns_ref": "email_columns"
        },
        {
          "name": "support",
          "columns_ref": "email_columns"
        }
      ]
    },
    {
      "name": "settings",
      "id": "3d41d88a-e2f3-4b30-bfec-97fc49a4004a",
      "tables": [
        {
          "name": "customization",
          "ensure_rows_update_columns": ["default_light", "default_dark"],
          "primary_key": [
            "setting"
          ],
          "columns": [
            {
              "name": "setting",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "default_light",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "default_dark",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "preferences",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "older_choice",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "active",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "ensure_rows": [
            {
              "setting": "theme_mode",
              "default_light": "light",
              "default_dark": "dark",
              "active": "dark"
            },
            {
              "setting": "background_type",
              "default_light": "gradient",
              "default_dark": "gradient",
              "active": "gradient"
            },
            {
              "setting": "gradient_style",
              "default_light": "diffuse",
              "default_dark": "diffuse",
              "active": "diffuse"
            },
            {
              "setting": "gradient_orientation",
              "default_light": "135deg",
              "default_dark": "135deg",
              "active": "135deg"
            },
            {
              "setting": "color1",
              "default_light": "#F4F8FF",
              "default_dark": "#04070F",
              "active": "#04070F"
            },
            {
              "setting": "color2",
              "default_light": "#B9E6FF",
              "default_dark": "#0B2540",
              "active": "#0B2540"
            },
            {
              "setting": "color3",
              "default_light": "#BCC4FF",
              "default_dark": "#1B4E8C",
              "active": "#1B4E8C"
            },
            {
              "setting": "solid_color",
              "default_light": "#F4F8FF",
              "default_dark": "#04070F",
              "active": "#04070F"
            },
            {
              "setting": "font_family",
              "default_light": "Inter, ui-sans-serif, system-ui, sans-serif",
              "default_dark": "Inter, ui-sans-serif, system-ui, sans-serif",
              "active": "Inter, ui-sans-serif, system-ui, sans-serif"
            },
            {
              "setting": "font_weight",
              "default_light": "500",
              "default_dark": "500",
              "active": "500"
            },
            {
              "setting": "font_size",
              "default_light": "16",
              "default_dark": "16",
              "active": "16"
            },
            {
              "setting": "widget_background_style",
              "default_light": "lumaris",
              "default_dark": "lumaris",
              "active": "lumaris"
            },
            {
              "setting": "widget_gradient_style",
              "default_light": "diffuse",
              "default_dark": "diffuse",
              "active": "diffuse"
            },
            {
              "setting": "widget_gradient_orientation",
              "default_light": "135deg",
              "default_dark": "135deg",
              "active": "135deg"
            },
            {
              "setting": "widget_background_color1",
              "default_light": "#04070F",
              "default_dark": "#04070F",
              "active": "#04070F"
            },
            {
              "setting": "widget_background_color2",
              "default_light": "#0B2540",
              "default_dark": "#0B2540",
              "active": "#0B2540"
            },
            {
              "setting": "widget_background_color3",
              "default_light": "#1B4E8C",
              "default_dark": "#1B4E8C",
              "active": "#1B4E8C"
            },
            {
              "setting": "widget_solid_color",
              "default_light": "#080912",
              "default_dark": "#080912",
              "active": "#080912"
            },
            {
              "setting": "widget_font_family",
              "default_light": "rounded",
              "default_dark": "rounded",
              "active": "rounded"
            },
            {
              "setting": "widget_font_weight",
              "default_light": "500",
              "default_dark": "500",
              "active": "500"
            },
            {
              "setting": "widget_font_scale",
              "default_light": "regular",
              "default_dark": "regular",
              "active": "regular"
            },
            {
              "setting": "widget_font_color_mode",
              "default_light": "automatic",
              "default_dark": "automatic",
              "active": "automatic"
            },
            {
              "setting": "widget_font_color",
              "default_light": "#F2F0EB",
              "default_dark": "#F2F0EB",
              "active": "#F2F0EB"
            }
          ]
        },
        {
          "name": "workspace_prefs",
          "primary_key": [
            "user_id",
            "setting"
          ],
          "columns": [
            {
              "name": "user_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "setting",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "default_value",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "value",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "active",
              "type": "TEXT",
              "nullable": false,
              "default": "1"
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ]
        },
        {
          "name": "securities",
          "columns": [
            {
              "name": "security",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "default_medium",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "default_hard",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "preferences",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "older_choice",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "active",
              "type": "TEXT",
              "nullable": false
            }
          ]
        },
        {
          "name": "ai_providers",
          "primary_key": [
            "provider_id"
          ],
          "columns": [
            {
              "name": "provider_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "provider_url",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "models_url",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "quota_url",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "transport",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "gateway_route",
              "type": "TEXT",
              "nullable": false,
              "default": ""
            },
            {
              "name": "supports_reasoning",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "supports_web_search",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "request_format",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "default_parameters",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "models_json",
              "type": "TEXT",
              "nullable": false,
              "default": "[]"
            },
            {
              "name": "is_builtin",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "cloudflare_managed",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "enabled",
              "type": "INTEGER",
              "nullable": false,
              "default": "1"
            },
            {
              "name": "public_models",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "ensure_rows": [
            {
              "provider_id": "gemini",
              "name": "Gemini",
              "provider_url": "https://generativelanguage.googleapis.com",
              "models_url": "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
              "quota_url": "",
              "transport": "gemini_generate",
              "supports_reasoning": 1,
              "supports_web_search": 1,
              "request_format": "{\"protocol\":\"gemini_generate\",\"path\":\"/v1beta/models/{{model}}:generateContent\",\"headers\":{\"Content-Type\":\"application/json\",\"x-goog-api-key\":\"{{token}}\"},\"body\":{\"systemInstruction\":{\"parts\":[{\"text\":\"{{system}}\"}]},\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"{{prompt}}\"}]}],\"generationConfig\":{\"maxOutputTokens\":\"{{max_tokens}}\"}},\"response_path\":\"candidates.0.content.parts\",\"models_path\":\"models\",\"model_id_path\":\"name\",\"model_name_path\":\"displayName\"}",
              "default_parameters": "{\"name\":\"Gemini\",\"provider_url\":\"https://generativelanguage.googleapis.com\",\"models_url\":\"https://generativelanguage.googleapis.com/v1beta/models?pageSize=100\",\"quota_url\":\"\",\"transport\":\"gemini_generate\",\"supports_reasoning\":true,\"supports_web_search\":true,\"request_format\":{\"protocol\":\"gemini_generate\",\"path\":\"/v1beta/models/{{model}}:generateContent\",\"headers\":{\"Content-Type\":\"application/json\",\"x-goog-api-key\":\"{{token}}\"},\"body\":{\"systemInstruction\":{\"parts\":[{\"text\":\"{{system}}\"}]},\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"{{prompt}}\"}]}],\"generationConfig\":{\"maxOutputTokens\":\"{{max_tokens}}\"}},\"response_path\":\"candidates.0.content.parts\",\"models_path\":\"models\",\"model_id_path\":\"name\",\"model_name_path\":\"displayName\"},\"public_models\":false,\"gateway_route\":\"google-ai-studio\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 1,
              "enabled": 1,
              "public_models": 0,
              "gateway_route": "google-ai-studio"
            },
            {
              "provider_id": "groq",
              "name": "Groq",
              "provider_url": "https://api.groq.com/openai/v1",
              "models_url": "https://api.groq.com/openai/v1/models",
              "quota_url": "",
              "transport": "openai_chat",
              "supports_reasoning": 1,
              "supports_web_search": 0,
              "request_format": "{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\",\"speech\":{\"path\":\"/audio/transcriptions\",\"model\":\"whisper-large-v3\",\"response_path\":\"text\"}}",
              "default_parameters": "{\"name\":\"Groq\",\"provider_url\":\"https://api.groq.com/openai/v1\",\"models_url\":\"https://api.groq.com/openai/v1/models\",\"quota_url\":\"\",\"transport\":\"openai_chat\",\"supports_reasoning\":true,\"supports_web_search\":false,\"request_format\":{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\",\"speech\":{\"path\":\"/audio/transcriptions\",\"model\":\"whisper-large-v3\",\"response_path\":\"text\"}},\"public_models\":false,\"gateway_route\":\"groq\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 1,
              "enabled": 1,
              "public_models": 0,
              "gateway_route": "groq"
            },
            {
              "provider_id": "openrouter",
              "name": "OpenRouter",
              "provider_url": "https://openrouter.ai/api/v1",
              "models_url": "https://openrouter.ai/api/v1/models/user",
              "quota_url": "https://openrouter.ai/api/v1/key",
              "transport": "openai_chat",
              "supports_reasoning": 1,
              "supports_web_search": 0,
              "request_format": "{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\"}",
              "default_parameters": "{\"name\":\"OpenRouter\",\"provider_url\":\"https://openrouter.ai/api/v1\",\"models_url\":\"https://openrouter.ai/api/v1/models/user\",\"quota_url\":\"https://openrouter.ai/api/v1/key\",\"transport\":\"openai_chat\",\"supports_reasoning\":true,\"supports_web_search\":false,\"request_format\":{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\"},\"public_models\":false,\"gateway_route\":\"openrouter\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 1,
              "enabled": 1,
              "public_models": 0,
              "gateway_route": "openrouter"
            },
            {
              "provider_id": "openai",
              "name": "OpenAI · GPT",
              "provider_url": "https://api.openai.com/v1",
              "models_url": "https://api.openai.com/v1/models",
              "quota_url": "",
              "transport": "openai_responses",
              "supports_reasoning": 1,
              "supports_web_search": 0,
              "request_format": "{\"protocol\":\"openai_responses\",\"path\":\"/responses\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"instructions\":\"{{system}}\",\"input\":\"{{prompt}}\",\"max_output_tokens\":\"{{max_tokens}}\",\"store\":false},\"response_path\":\"output.0.content.0.text\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"id\"}",
              "default_parameters": "{\"name\":\"OpenAI · GPT\",\"provider_url\":\"https://api.openai.com/v1\",\"models_url\":\"https://api.openai.com/v1/models\",\"quota_url\":\"\",\"transport\":\"openai_responses\",\"supports_reasoning\":true,\"supports_web_search\":false,\"request_format\":{\"protocol\":\"openai_responses\",\"path\":\"/responses\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"instructions\":\"{{system}}\",\"input\":\"{{prompt}}\",\"max_output_tokens\":\"{{max_tokens}}\",\"store\":false},\"response_path\":\"output.0.content.0.text\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"id\"},\"public_models\":false,\"gateway_route\":\"openai\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 1,
              "enabled": 1,
              "public_models": 0,
              "gateway_route": "openai"
            },
            {
              "provider_id": "anthropic",
              "name": "Anthropic · Claude",
              "provider_url": "https://api.anthropic.com/v1",
              "models_url": "https://api.anthropic.com/v1/models?limit=100",
              "quota_url": "",
              "transport": "anthropic_messages",
              "supports_reasoning": 1,
              "supports_web_search": 0,
              "request_format": "{\"protocol\":\"anthropic_messages\",\"path\":\"/messages\",\"headers\":{\"Content-Type\":\"application/json\",\"x-api-key\":\"{{token}}\",\"anthropic-version\":\"2023-06-01\"},\"body\":{\"model\":\"{{model}}\",\"max_tokens\":\"{{max_tokens}}\",\"system\":\"{{system}}\",\"messages\":[{\"role\":\"user\",\"content\":\"{{prompt}}\"}]},\"response_path\":\"content.0.text\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"display_name\"}",
              "default_parameters": "{\"name\":\"Anthropic · Claude\",\"provider_url\":\"https://api.anthropic.com/v1\",\"models_url\":\"https://api.anthropic.com/v1/models?limit=100\",\"quota_url\":\"\",\"transport\":\"anthropic_messages\",\"supports_reasoning\":true,\"supports_web_search\":false,\"request_format\":{\"protocol\":\"anthropic_messages\",\"path\":\"/messages\",\"headers\":{\"Content-Type\":\"application/json\",\"x-api-key\":\"{{token}}\",\"anthropic-version\":\"2023-06-01\"},\"body\":{\"model\":\"{{model}}\",\"max_tokens\":\"{{max_tokens}}\",\"system\":\"{{system}}\",\"messages\":[{\"role\":\"user\",\"content\":\"{{prompt}}\"}]},\"response_path\":\"content.0.text\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"display_name\"},\"public_models\":false,\"gateway_route\":\"anthropic\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 1,
              "enabled": 1,
              "public_models": 0,
              "gateway_route": "anthropic"
            },
            {
              "provider_id": "hackclub",
              "name": "Hack Club AI",
              "provider_url": "https://ai.hackclub.com/proxy/v1",
              "models_url": "https://ai.hackclub.com/proxy/v1/models",
              "quota_url": "https://ai.hackclub.com/proxy/v1/stats",
              "transport": "openai_chat",
              "supports_reasoning": 1,
              "supports_web_search": 1,
              "request_format": "{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\"}",
              "default_parameters": "{\"name\":\"Hack Club AI\",\"provider_url\":\"https://ai.hackclub.com/proxy/v1\",\"models_url\":\"https://ai.hackclub.com/proxy/v1/models\",\"quota_url\":\"https://ai.hackclub.com/proxy/v1/stats\",\"transport\":\"openai_chat\",\"supports_reasoning\":true,\"supports_web_search\":true,\"request_format\":{\"protocol\":\"openai_chat\",\"path\":\"/chat/completions\",\"headers\":{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"},\"body\":{\"model\":\"{{model}}\",\"messages\":[{\"role\":\"system\",\"content\":\"{{system}}\"},{\"role\":\"user\",\"content\":\"{{prompt}}\"}],\"max_tokens\":\"{{max_tokens}}\"},\"response_path\":\"choices.0.message.content\",\"models_path\":\"data\",\"model_id_path\":\"id\",\"model_name_path\":\"name\"},\"public_models\":true,\"gateway_route\":\"\"}",
              "models_json": "[]",
              "is_builtin": 1,
              "cloudflare_managed": 0,
              "enabled": 0,
              "public_models": 1,
              "gateway_route": ""
            }
          ],
          "indexes": [
            {
              "name": "idx_ai_providers_enabled",
              "columns": [
                "enabled"
              ]
            }
          ]
        },
        {
          "name": "ai_provider_secrets",
          "primary_key": [
            "provider_id"
          ],
          "columns": [
            {
              "name": "provider_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "encrypted_token",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ]
        },
        {
          "name": "account_profile",
          "primary_key": [
            "user_id"
          ],
          "columns": [
            {
              "name": "user_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "first_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "last_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ]
        },
        {
          "name": "account_notifications",
          "primary_key": [
            "id"
          ],
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "user_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "kind",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "title",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "link",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "read_at",
              "type": "TIMESTAMP",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ]
        },
        {
          "name": "ai_provider_usage_daily",
          "primary_key": [
            "provider_id",
            "usage_date",
            "model"
          ],
          "columns": [
            {
              "name": "provider_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "usage_date",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "model",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "requests",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "input_tokens",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "output_tokens",
              "type": "INTEGER",
              "nullable": false,
              "default": "0"
            },
            {
              "name": "updated_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "indexes": [
            {
              "name": "idx_ai_provider_usage_date",
              "columns": [
                "usage_date"
              ]
            }
          ]
        }
      ]
    },
    {
      "name": "storage",
      "id": "9cfb9eb2-8f45-4b86-8ab1-3807928e644a",
      "tables": [
        {
          "name": "artificial-intelligence",
          "columns": [
            {
              "name": "conversation_id",
              "type": "TEXT",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "status",
              "type": "TEXT",
              "nullable": false,
              "default": "deleted"
            },
            {
              "name": "created_at",
              "type": "TIMESTAMP",
              "nullable": true,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ]
        },
        {
          "name": "files",
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "path",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "size",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "last_modified",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created",
              "type": "TEXT",
              "nullable": false,
              "default_sql": "datetime('now')"
            },
            {
              "name": "source",
              "type": "TEXT",
              "nullable": false,
              "default": "mega"
            },
            {
              "name": "remote_path",
              "type": "TEXT",
              "nullable": true
            }
          ]
        }
      ]
    },
    {
      "name": "learning",
      "id": "81b6860b-f4e2-44e3-94ae-670ab4c96cbe",
      "tables": [
        {
          "name": "learning_sessions",
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "subject_id",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "subject_name",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "chapter_id",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "chapter_name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "activity_type",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "method",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "status",
              "type": "TEXT",
              "nullable": false,
              "default": "active"
            },
            {
              "name": "difficulty",
              "type": "INTEGER",
              "nullable": false,
              "default": 3
            },
            {
              "name": "duration_seconds",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "correct_count",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "question_count",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "score",
              "type": "REAL",
              "nullable": true
            },
            {
              "name": "points",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "content_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "progress_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "answers_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "metrics_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "summary",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "updated_at",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "completed_at",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "saved_at",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "linked_tasks_id",
              "type": "INTEGER",
              "nullable": true
            }
          ],
          "indexes": [
            {
              "name": "idx_learning_sessions_chapter_status",
              "columns": [
                "chapter_id",
                "status",
                "created_at"
              ]
            },
            {
              "name": "idx_learning_sessions_resume_lookup",
              "columns": [
                "chapter_id",
                "activity_type",
                "method",
                "status",
                "updated_at"
              ]
            },
            {
              "name": "idx_learning_sessions_recent_scores",
              "columns": [
                "chapter_id",
                "status",
                "saved_at",
                "activity_type"
              ]
            }
          ]
        },
        {
          "name": "learning_session_events",
          "columns": [
            {
              "name": "event_id",
              "type": "INTEGER",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "session_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "step_index",
              "type": "INTEGER",
              "nullable": false
            },
            {
              "name": "event_type",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "question_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "answer_json",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "is_correct",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "quality",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "difficulty",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "response_seconds",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "points",
              "type": "INTEGER",
              "nullable": false,
              "default": 0
            },
            {
              "name": "feedback",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false
            }
          ],
          "indexes": [
            {
              "name": "idx_learning_session_events_session",
              "columns": [
                "session_id",
                "step_index"
              ]
            }
          ]
        }
      ]
    },
    {
      "name": "luma_data",
      "tables": [
        {
          "name": "luma_messages",
          "primary_key": [
            "id"
          ],
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "role",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "content",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "indexes": [
            {
              "name": "idx_luma_messages_created",
              "columns": [
                "created_at"
              ]
            }
          ]
        },
        {
          "name": "luma_turns",
          "primary_key": [
            "id"
          ],
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "user_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "state",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false,
              "default_sql": "CURRENT_TIMESTAMP"
            },
            {
              "name": "updated_at",
              "type": "TEXT",
              "nullable": false,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "indexes": [
            {
              "name": "idx_luma_turns_state",
              "columns": [
                "state",
                "updated_at"
              ]
            }
          ]
        },
        {
          "name": "luma_pending_actions",
          "primary_key": [
            "id"
          ],
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "user_id",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "database_name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "table_name",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "row_key_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "before_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "changes_json",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "summary",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "status",
              "type": "TEXT",
              "nullable": false,
              "default": "pending"
            },
            {
              "name": "expires_at",
              "type": "TEXT",
              "nullable": false
            },
            {
              "name": "created_at",
              "type": "TEXT",
              "nullable": false,
              "default_sql": "CURRENT_TIMESTAMP"
            }
          ],
          "indexes": [
            {
              "name": "idx_luma_pending_user_status",
              "columns": [
                "user_id",
                "status",
                "expires_at"
              ]
            }
          ]
        }
      ]
    },
    {
      "name": "services_mail",
      "tables": [
        {
          "name": "emails",
          "columns": [
            {
              "name": "id",
              "type": "TEXT",
              "nullable": false,
              "primary_key": true
            },
            {
              "name": "received_at",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "message_id",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "sender",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "recipients",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "cc",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "bcc",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "subject",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "text_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "html_body",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "headers",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "attachments",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "raw",
              "type": "TEXT",
              "nullable": true
            },
            {
              "name": "size",
              "type": "INTEGER",
              "nullable": true
            },
            {
              "name": "subdomain",
              "type": "TEXT",
              "nullable": true
            }
          ]
        }
      ]
    }
  ]
}

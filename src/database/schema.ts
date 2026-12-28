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
    "tables[].ensure_rows": "liste de lignes (objets {colonne: valeur}) insérées uniquement si leur clé primaire est absente — vérifié à chaque sync, jamais d'écrasement",
    "type": "vide = colonne sans type déclaré (affinité BLOB), comme dans le schéma d'origine",
    "tables[].indexes": "index déclaratif {name, columns, unique?} — créé si absent et vérifié à chaque synchronisation",
    "tables[].drop_existing_for_rename": "si true avec renamed_from, supprime la table cible existante puis renomme la source; les données de la source sont conservées",
    "tables[].drop_indexes_after_rename": "index anciens à supprimer après le renommage explicite d’une table"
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
              "default_light": "linear",
              "default_dark": "linear",
              "active": "linear"
            },
            {
              "setting": "gradient_orientation",
              "default_light": "135deg",
              "default_dark": "135deg",
              "active": "135deg"
            },
            {
              "setting": "color1",
              "default_light": "#FFF4F8",
              "default_dark": "#1C1C20",
              "active": "#1C1C20"
            },
            {
              "setting": "color2",
              "default_light": "#7B3FE4",
              "default_dark": "#2548D8",
              "active": "#2548D8"
            },
            {
              "setting": "color3",
              "default_light": "#FF8FCF",
              "default_dark": "#FF8A1F",
              "active": "#FF8A1F"
            },
            {
              "setting": "solid_color",
              "default_light": "#f8fafc",
              "default_dark": "#08100f",
              "active": "#08100f"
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
};
